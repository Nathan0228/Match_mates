package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"html"
	"io"
	"mime"
	"net/http"
	"net/mail"
	"net/smtp"
	"os"
	"strings"
	"time"
)

const (
	codeLifetime     = 10 * time.Minute
	codeCooldown     = time.Minute
	registrationCode = "注册验证"
	resetCode        = "重置密码"
)

type mailer struct {
	from                                   string
	apiKey                                 string
	client                                 *http.Client
	smtpHost, smtpPort, smtpUser, smtpPass string
}

// A nil mailer is only allowed for offline development.
func loadMailer(dev bool) (*mailer, error) {
	key := strings.TrimSpace(os.Getenv("RESEND_API_KEY"))
	from := strings.TrimSpace(os.Getenv("RESEND_FROM"))
	if key != "" || from != "" {
		if key == "" || strings.ContainsAny(key, " \t\r\n") {
			return nil, errors.New("RESEND_API_KEY must contain a Resend API key")
		}
		addr, err := mail.ParseAddress(from)
		if err != nil || addr.Address != from {
			return nil, errors.New("RESEND_FROM must be a sender address on a verified domain")
		}
		return &mailer{from: from, apiKey: key, client: &http.Client{
			Timeout:       8 * time.Second,
			CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
		}}, nil
	}
	host := os.Getenv("SMTP_HOST")
	if dev && host == "" {
		return nil, nil
	}
	user, pass := os.Getenv("SMTP_USER"), os.Getenv("SMTP_PASS")
	if host == "" || user == "" || pass == "" {
		return nil, errors.New("configure RESEND_API_KEY and RESEND_FROM, or SMTP_HOST, SMTP_USER and SMTP_PASS")
	}
	return &mailer{from: env("SMTP_FROM", user), smtpHost: host, smtpPort: env("SMTP_PORT", "587"), smtpUser: user, smtpPass: pass}, nil
}

type resendMessage struct {
	From    string   `json:"from"`
	To      []string `json:"to"`
	Subject string   `json:"subject"`
	Text    string   `json:"text"`
	HTML    string   `json:"html"`
}

func (a *App) sendCode(ctx context.Context, email, code, purpose string) error {
	m := a.mail
	if m == nil {
		if a.dev {
			return nil
		}
		return errors.New("mail service unavailable")
	}
	subject := "【见山】" + purpose + "验证码"
	body := "你的" + purpose + "验证码是 " + code + "，10 分钟内有效。请勿向他人透露验证码。\n\n如果不是你本人操作，请忽略此邮件。\n\n请勿回复此邮件。"
	if m.apiKey == "" {
		msg := "From: " + m.from + "\r\nTo: " + email + "\r\nSubject: " + mime.QEncoding.Encode("UTF-8", subject) + "\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=UTF-8\r\n\r\n" + body
		if err := smtp.SendMail(m.smtpHost+":"+m.smtpPort, smtp.PlainAuth("", m.smtpUser, m.smtpPass, m.smtpHost), m.from, []string{email}, []byte(msg)); err != nil {
			return errors.New("SMTP delivery failed")
		}
		return nil
	}
	message := resendMessage{
		From: "见山 <" + m.from + ">", To: []string{email}, Subject: subject, Text: body,
		HTML: fmt.Sprintf(`<div lang="zh-CN" style="max-width:480px;margin:24px auto;padding:28px;color:#203f34;font:16px/1.8 sans-serif">
<strong>见山 · %s</strong><p>请在 10 分钟内输入以下验证码</p>
<p style="background:#edf5ee;padding:16px;text-align:center;font:bold 30px monospace;letter-spacing:5px">%s</p>
<p style="font-size:14px">请勿向他人透露验证码。如果不是你本人操作，请忽略此邮件。</p>
<p style="font-size:14px">请勿回复此邮件。</p>
</div>`, html.EscapeString(purpose), html.EscapeString(code)),
	}
	data, err := json.Marshal(message)
	if err != nil {
		return err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, "https://api.resend.com/emails", bytes.NewReader(data))
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+m.apiKey)
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("User-Agent", "MatchMates/1.0")
	resp, err := m.client.Do(req)
	if err != nil {
		return errors.New("Resend request failed or timed out")
	}
	defer resp.Body.Close()
	// Provider responses may include addresses. Log only the HTTP status.
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return fmt.Errorf("Resend HTTP %d", resp.StatusCode)
	}
	var result struct {
		ID string `json:"id"`
	}
	if err := json.NewDecoder(io.LimitReader(resp.Body, 8192)).Decode(&result); err != nil || result.ID == "" {
		return errors.New("Resend did not return a message ID")
	}
	return nil
}
