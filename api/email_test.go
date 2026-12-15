package main

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"regexp"
	"strings"
	"testing"
)

func TestMailerSettings(t *testing.T) {
	for _, key := range []string{"RESEND_API_KEY", "RESEND_FROM", "SMTP_HOST", "SMTP_USER", "SMTP_PASS"} {
		t.Setenv(key, "")
	}
	if m, err := loadMailer(true); m != nil || err != nil {
		t.Fatal("expected offline development")
	}
	if _, err := loadMailer(false); err == nil {
		t.Fatal("missing production mail configuration accepted")
	}
	t.Setenv("RESEND_FROM", "sender@example.org")
	if _, err := loadMailer(true); err == nil {
		t.Fatal("missing key accepted")
	}
	t.Setenv("RESEND_API_KEY", "re_mock")
	for _, from := range []string{"", "invalid", "a@example.org, b@example.org"} {
		t.Setenv("RESEND_FROM", from)
		if _, err := loadMailer(false); err == nil {
			t.Fatal("invalid sender accepted")
		}
	}
}

type mockResend func(*http.Request) (*http.Response, error)

func (f mockResend) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

func mailTestApp(t *testing.T, transport mockResend) *App {
	t.Helper()
	t.Setenv("RESEND_FROM", "sender@example.org")
	t.Setenv("RESEND_API_KEY", "re_mock")
	a := paymentTestApp(t)
	m, err := loadMailer(false)
	if err != nil {
		t.Fatal(err)
	}
	m.client.Transport = transport
	a.mail = m
	return a
}

func providerReply(status int, body string) (*http.Response, error) {
	return &http.Response{StatusCode: status, Body: io.NopCloser(strings.NewReader(body))}, nil
}

const signupBody = `{"email":"new@mails.ucas.ac.cn","password":"password123","nickname":"同学","gender":"male","seeking":"female"}`
const resetBody = `{"email":"alice@mails.ucas.ac.cn"}`

func TestResendDelivery(t *testing.T) {
	var sent []resendMessage
	a := mailTestApp(t, func(r *http.Request) (*http.Response, error) {
		if r.URL.String() != "https://api.resend.com/emails" || r.Method != "POST" ||
			r.Header.Get("Authorization") != "Bearer re_mock" || r.Header.Get("Content-Type") != "application/json" {
			t.Error("invalid Resend request")
		}
		var message resendMessage
		if err := json.NewDecoder(r.Body).Decode(&message); err != nil {
			t.Error(err)
		}
		sent = append(sent, message)
		return providerReply(200, `{"id":"mock-id"}`)
	})
	post := func(handler http.HandlerFunc, body string, want int) {
		t.Helper()
		w := paymentCall(handler, "POST", "/api/test", "", "", body)
		if w.Code != want || strings.Contains(w.Body.String(), "dev_code") {
			t.Fatalf("unexpected response %d, expected %d without dev_code", w.Code, want)
		}
		if want == 429 && w.Header().Get("Retry-After") == "" {
			t.Error("missing retry interval")
		}
	}
	post(a.register, signupBody, 201)
	post(a.resendCode, signupBody, 429)
	if _, err := a.db.Exec(`UPDATE email_codes SET expires_at=expires_at-61`); err != nil {
		t.Fatal(err)
	}
	post(a.resendCode, signupBody, 200)
	post(a.requestPasswordReset, resetBody, 200)
	post(a.requestPasswordReset, resetBody, 200)
	if len(sent) != 3 {
		t.Fatalf("got %d provider calls", len(sent))
	}
	digits := regexp.MustCompile(`[0-9]{6}`)
	for i, msg := range sent {
		recipient, purpose := "new@mails.ucas.ac.cn", registrationCode
		if i == 2 {
			recipient, purpose = "alice@mails.ucas.ac.cn", resetCode
		}
		code := digits.FindString(msg.Text)
		if msg.From != "见山 <sender@example.org>" || len(msg.To) != 1 || msg.To[0] != recipient ||
			!strings.Contains(msg.Subject, purpose) || code == "" || !strings.Contains(msg.HTML, code) {
			t.Fatalf("incorrect email %d", i)
		}
	}
	post(a.verifyEmail, `{"email":"new@mails.ucas.ac.cn","code":"`+digits.FindString(sent[1].Text)+`"}`, 200)
	post(a.confirmPasswordReset, `{"email":"alice@mails.ucas.ac.cn","password":"new-password","code":"`+digits.FindString(sent[2].Text)+`"}`, 200)
}

func TestResendFailure(t *testing.T) {
	status := 403
	a := mailTestApp(t, func(r *http.Request) (*http.Response, error) {
		switch status {
		case 0:
			return nil, context.DeadlineExceeded
		case 200:
			return providerReply(200, `{"id":"mock-id"}`)
		default:
			return providerReply(status, `{"message":"provider detail"}`)
		}
	})
	post := func(handler http.HandlerFunc, body string, want int) {
		t.Helper()
		w := paymentCall(handler, "POST", "/api/test", "", "", body)
		if w.Code != want || strings.Contains(w.Body.String(), "provider detail") || strings.Contains(w.Body.String(), "dev_code") {
			t.Fatalf("unexpected error response %d", w.Code)
		}
	}
	post(a.register, signupBody, 503)
	status = 202 // No message ID.
	post(a.register, signupBody, 503)
	status = 200
	post(a.register, signupBody, 201)
	if _, err := a.db.Exec(`UPDATE email_codes SET expires_at=expires_at-61`); err != nil {
		t.Fatal(err)
	}
	currentHash := func() string {
		var hash string
		if err := a.db.QueryRow(`SELECT code_hash FROM email_codes`).Scan(&hash); err != nil {
			t.Fatal(err)
		}
		return hash
	}
	before := currentHash()
	status = 0
	post(a.resendCode, signupBody, 503)
	if currentHash() != before {
		t.Fatal("failed delivery replaced a valid code")
	}
	post(a.requestPasswordReset, resetBody, 200)
	var n int
	if err := a.db.QueryRow(`SELECT count(*) FROM password_reset_codes`).Scan(&n); err != nil || n != 0 {
		t.Fatal("undelivered reset code retained")
	}
}
