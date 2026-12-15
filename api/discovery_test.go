package main

import (
	"encoding/json"
	"fmt"
	"math"
	"strings"
	"testing"
	"time"
)

func TestCompatibilitySignals(t *testing.T) {
	p := MatchPreferences{Intent: "friends", Available: []string{"周末白天"}}
	u := User{Preferences: p, Hobbies: []string{"骑行", "阅读"}, Campus: "玉泉路校区"}
	c := Candidate{Preferences: p, Hobbies: u.Hobbies, Campus: " 玉泉路 "}
	aligned, reasons := compatibility(u, c)
	if !strings.Contains(strings.Join(reasons, " "), "周末白天都有空") || !sameCampus(u.Campus, c.Campus) || sameCampus("", "") {
		t.Fatal(reasons)
	}
	c.Preferences = MatchPreferences{}
	neutral := similarity(u, c)
	c.Preferences = MatchPreferences{Intent: "dating", Available: []string{"工作日白天"}}
	different := similarity(u, c)
	if !(different < neutral && neutral < aligned) {
		t.Fatalf("expected ordered scores, got %v %v %v", different, neutral, aligned)
	}
	other := User{Preferences: c.Preferences, Hobbies: c.Hobbies, Campus: c.Campus}
	if math.Abs(similarity(other, Candidate{Preferences: p, Hobbies: u.Hobbies, Campus: u.Campus})-different) > 1e-8 {
		t.Fatal("asymmetric")
	}
	u.Media.Movies = []MediaItem{{Title: "同名", TMDBID: 7}}
	c.Media.Movies = []MediaItem{{Title: "同名", TMDBID: 9}}
	if similarity(u, c) != different {
		t.Fatal("conflicting TMDB IDs")
	}
	c.Media.Movies[0].TMDBID = 7
	if similarity(u, c) <= different {
		t.Fatal("same movie should boost score")
	}
	for _, bad := range []MatchPreferences{{Intent: "other"}, {Available: []string{"未知"}}, {Available: []string{"周末白天", "周末白天"}}} {
		if validPreferences(bad) {
			t.Fatal("accepted", bad)
		}
	}
}

func TestDiscoveryPagesAndStats(t *testing.T) {
	a := paymentTestApp(t)
	intro := strings.Repeat("认真生活", 6)
	_, err := a.db.Exec(`UPDATE users SET gender='male',seeking='male',paid=1,card_status='approved',intro=?,campus='雁栖湖',hobbies='["电影","阅读"]',match_preferences='{"intent":"friends","available":["周末晚上"]}' WHERE id!='admin'`, intro)
	if err != nil {
		t.Fatal(err)
	}
	for i := 0; i < 31; i++ {
		id := fmt.Sprintf("p%02d", i)
		_, err := a.db.Exec(`INSERT INTO users(id,email,nickname,password_hash,gender,seeking,email_verified,paid,card_status,intro,hobbies,created_at) VALUES(?,?,?,'hash','male','male',1,1,'approved',?,'["跑步","登山"]',?)`, id, id+"@mails.ucas.ac.cn", id, intro, time.Now().Unix())
		if err != nil {
			t.Fatal(err)
		}
	}
	check := func(q string, total, size int, first string) {
		t.Helper()
		w := paymentCall(a.candidates, "GET", "/api/candidates?"+q, "alice", "", "")
		var data struct {
			Candidates []Candidate
			Total      int
		}
		if w.Code != 200 || json.Unmarshal(w.Body.Bytes(), &data) != nil || data.Total != total || len(data.Candidates) != size || size > 0 && data.Candidates[0].ID != first || strings.Contains(w.Body.String(), "@mails") {
			t.Fatalf("query %s: %s", q, w.Body.String())
		}
	}
	check("", 32, 12, "bob")
	check("page=3", 32, 8, "p23")
	check("page=9", 32, 8, "p23")
	check("campus=1&interest=1&intent=1&time=1", 1, 1, "bob")
	if _, err := a.db.Exec(`UPDATE users SET campus='玉泉路' WHERE id='p30'`); err != nil {
		t.Fatal(err)
	}
	if _, err := a.db.Exec(`UPDATE users SET campus='玉泉路校区' WHERE id='alice'`); err != nil {
		t.Fatal(err)
	}
	check("campus=1", 1, 1, "p30")
	check("scope=sent", 0, 0, "")
	if got := paymentCall(a.like, "POST", "/api/likes/bob", "alice", "bob", ""); got.Code != 200 {
		t.Fatal(got.Body)
	}
	check("scope=sent", 1, 1, "bob")
	check("scope=new", 31, 12, "p30")
	if got := paymentCall(a.like, "POST", "/api/likes/alice", "bob", "alice", ""); got.Code != 200 {
		t.Fatal(got.Body)
	}
	if _, err := a.db.Exec("UPDATE users SET matching_enabled=0 WHERE id='bob'"); err != nil {
		t.Fatal(err)
	}
	check("scope=sent", 0, 0, "")
	summary := paymentCall(a.adminSummary, "GET", "/api/admin/summary", "admin", "", "")
	var counts map[string]int
	if json.Unmarshal(summary.Body.Bytes(), &counts) != nil || counts["active_users"] != 32 || counts["paused_users"] != 1 || counts["recent_pairs"] != 1 || counts["mutual_pairs"] != 1 || counts["recent_likes"] != 2 {
		t.Fatal(summary.Body)
	}
	users := paymentCall(a.adminUsers, "GET", "/api/admin/users?filter=paused", "admin", "", "")
	if !strings.Contains(users.Body.String(), `"total":1`) {
		t.Fatal(users.Body)
	}
}

func TestSiteInfoAndRevision(t *testing.T) {
	a := paymentTestApp(t)
	if err := migrate(a.db); err != nil {
		t.Fatal(err)
	}
	save := func(user, body string, code int) {
		t.Helper()
		w := paymentCall(a.updateSiteInfo, "PUT", "/api/admin/site", user, "", body)
		if w.Code != code {
			t.Fatalf("got %d: %s", w.Code, w.Body)
		}
	}
	save("alice", "{}", 403)
	save("admin", `{"contact":"invalid"}`, 400)
	save("admin", `{"notice":"`+strings.Repeat("字", 161)+`"}`, 400)
	save("admin", `{"notice":" 开放注册 ","contact":"hello@example.com","revision":0}`, 200)
	save("admin", `{"notice":"old","revision":0}`, 409)
	read := paymentCall(a.siteInfo, "GET", "/api/site", "", "", "")
	if !strings.Contains(read.Body.String(), `"notice":"开放注册"`) || !strings.Contains(read.Body.String(), `"revision":1`) {
		t.Fatal(read.Body)
	}
	save("admin", `{"revision":1}`, 200)
}

func TestReviewReasonAndProfileTags(t *testing.T) {
	a := paymentTestApp(t)
	if _, err := a.db.Exec(`UPDATE users SET card_status='pending',card_path=? WHERE id='bob'`, t.TempDir()+"/missing.jpg"); err != nil {
		t.Fatal(err)
	}
	w := paymentCall(a.adminDecision, "POST", "/api/admin/reviews/bob", "admin", "bob", `{"decision":"rejected","reason":"照片模糊"}`)
	if w.Code != 200 {
		t.Fatal(w.Body)
	}
	history := paymentCall(a.adminHistory, "GET", "/api/admin/history", "admin", "", "")
	var body string
	if err := a.db.QueryRow("SELECT body FROM notifications WHERE user_id='bob'").Scan(&body); err != nil || !strings.Contains(body, "照片模糊") || !strings.Contains(history.Body.String(), "照片模糊") {
		t.Fatal(body, history.Body, err)
	}
	w = paymentCall(a.profile, "PUT", "/api/profile", "alice", "", `{"nickname":"同学","gender":"male","seeking":"female","intro":"`+strings.Repeat("介绍", 12)+`","hobbies":["Jazz"," jazz "]}`)
	if w.Code != 400 {
		t.Fatal(w.Body)
	}
}
