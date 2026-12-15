package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestLoadDotEnvUsesLocalFileWithoutOverridingHost(t *testing.T) {
	path := filepath.Join(t.TempDir(), ".env")
	const localKey = "MATCHMATES_TEST_LOCAL_SETTING"
	if _, exists := os.LookupEnv(localKey); exists {
		t.Fatalf("unexpected preexisting %s", localKey)
	}
	t.Cleanup(func() { _ = os.Unsetenv(localKey) })
	t.Setenv("TMDB_API_KEY", "host-key")
	if err := os.WriteFile(path, []byte("# local settings\nTMDB_API_KEY=file-key\n"+localKey+"=\"local-value\"\n"), 0600); err != nil {
		t.Fatal(err)
	}
	if err := loadDotEnv(path); err != nil {
		t.Fatal(err)
	}
	if got := os.Getenv("TMDB_API_KEY"); got != "host-key" {
		t.Fatal("host environment was overwritten")
	}
	if got := os.Getenv(localKey); got != "local-value" {
		t.Fatalf("local setting = %q", got)
	}
	if err := loadDotEnv(filepath.Join(t.TempDir(), "missing")); err != nil {
		t.Fatalf("missing local file: %v", err)
	}
	if err := os.WriteFile(path, []byte("bad line"), 0600); err != nil {
		t.Fatal(err)
	}
	if err := loadDotEnv(path); err == nil || !strings.Contains(err.Error(), "line 1") {
		t.Fatalf("invalid file error = %v", err)
	}
}

func TestProductionSettings(t *testing.T) {
	t.Setenv("RESEND_API_KEY", "")
	t.Setenv("RESEND_FROM", "")
	for _, key := range []string{"SMTP_HOST", "SMTP_USER", "SMTP_PASS"} {
		t.Setenv(key, "example")
	}
	const admin = "test@mails.ucas.ac.cn"
	const origin = "https://meet.example.com"
	if err := validateProduction(origin, admin); err != nil {
		t.Fatal(err)
	}
	for _, bad := range []string{"http://example.com", origin + "/", origin + "/api", "https://", ""} {
		if validateProduction(bad, admin) == nil {
			t.Fatalf("invalid origin: %s", bad)
		}
	}
	if m, err := loadMailer(false); err != nil || m.smtpHost != "example" {
		t.Fatal("SMTP configuration rejected")
	}
	t.Setenv("SMTP_PASS", "")
	if _, err := loadMailer(false); err == nil {
		t.Fatal("missing SMTP password accepted")
	}
}
