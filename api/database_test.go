package main

import (
	"database/sql"
	"github.com/go-sql-driver/mysql"
	"os"
	"testing"
)

// Set MM_TEST_MARIADB_PORT only for a disposable, local test server.
// Never connect to DB_NAME or reuse production credentials in tests.
func testDatabase(t *testing.T) (*sql.DB, error) {
	t.Helper()
	port := os.Getenv("MM_TEST_MARIADB_PORT")
	if port == "" {
		return sql.Open("sqlite", ":memory:")
	}
	cfg := mysql.NewConfig()
	cfg.Net = "tcp"
	cfg.Addr = "127.0.0.1:" + port
	cfg.User = os.Getenv("MM_TEST_MARIADB_USER")
	cfg.Passwd = os.Getenv("MM_TEST_MARIADB_PASSWORD")
	if cfg.User == "" || cfg.Passwd == "" {
		t.Fatal("set MM_TEST_MARIADB_USER and MM_TEST_MARIADB_PASSWORD")
	}
	c, err := mysql.NewConnector(cfg)
	if err != nil {
		return nil, err
	}
	admin := sql.OpenDB(c)
	name := "mm_test_" + randomHex(8)
	if _, err := admin.Exec("CREATE DATABASE " + name + " CHARACTER SET utf8mb4 COLLATE utf8mb4_bin"); err != nil {
		admin.Close()
		return nil, err
	}
	t.Cleanup(func() {
		defer admin.Close()
		if _, err := admin.Exec("DROP DATABASE " + name); err != nil {
			t.Error(err)
		}
	})
	t.Setenv("DB_DRIVER", "mariadb")
	t.Setenv("DB_HOST", "127.0.0.1")
	t.Setenv("DB_PORT", port)
	t.Setenv("DB_NAME", name)
	t.Setenv("DB_USER", cfg.User)
	t.Setenv("DB_PASSWORD", cfg.Passwd)
	return openDatabase()
}

func TestPaymentUniqueConstraints(t *testing.T) {
	a := paymentTestApp(t)
	order := func(id, user, status, ref string) error {
		_, err := a.db.Exec(`INSERT INTO payment_orders(id,user_id,channel,original_cents,discount_cents,payable_cents,status,transaction_ref,created_at) VALUES(?,?,'wechat',990,0,990,?,?,1)`, id, user, status, ref)
		return err
	}
	if err := order("one", "alice", "rejected", ""); err != nil {
		t.Fatal(err)
	}
	if err := order("two", "alice", "awaiting_payment", ""); err == nil {
		t.Fatal("duplicate open order accepted")
	}
	if err := order("three", "bob", "approved", "WX123456"); err != nil {
		t.Fatal(err)
	}
	if err := order("four", "alice", "approved", "WX123456"); err == nil {
		t.Fatal("duplicate receipt accepted")
	}
	if err := order("five", "alice", "cancelled", ""); err != nil {
		t.Fatal(err)
	}
}

func TestMatchingCountsCharacters(t *testing.T) {
	a := paymentTestApp(t)
	if _, err := a.db.Exec(`UPDATE users SET paid=1,card_status='approved',intro='不足二十个字符但超过二十字节',hobbies='["音乐","电影"]',gender='male',seeking='male' WHERE id='alice'`); err != nil {
		t.Fatal(err)
	}
	var count int
	if err := a.db.QueryRow("SELECT count(*) FROM users WHERE " + a.matchableCondition()).Scan(&count); err != nil || count != 0 {
		t.Fatalf("unexpected eligible count: %d %v", count, err)
	}
}
