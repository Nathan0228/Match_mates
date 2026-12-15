package main

import (
	"context"
	"database/sql"
	_ "embed"
	"errors"
	"fmt"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/go-sql-driver/mysql"
	_ "modernc.org/sqlite"
)

//go:embed mariadb.sql
var mariaSchema string

func openDatabase() (*sql.DB, error) {
	var db *sql.DB
	var err error
	switch env("DB_DRIVER", "sqlite") {
	case "sqlite":
		path := env("DB_PATH", "data/matchmates.db")
		if err := os.MkdirAll(filepath.Dir(path), 0700); err != nil {
			return nil, err
		}
		db, err = sql.Open("sqlite", path)
	case "mariadb":
		cfg := mysql.NewConfig()
		cfg.Net = "tcp"
		cfg.Addr = net.JoinHostPort(env("DB_HOST", "127.0.0.1"), env("DB_PORT", "3306"))
		cfg.User = os.Getenv("DB_USER")
		cfg.Passwd = os.Getenv("DB_PASSWORD")
		cfg.DBName = os.Getenv("DB_NAME")
		if cfg.User == "" || cfg.Passwd == "" || cfg.DBName == "" {
			return nil, errors.New("MariaDB requires DB_NAME, DB_USER and DB_PASSWORD")
		}
		cfg.Timeout = 5 * time.Second
		cfg.ReadTimeout = 30 * time.Second
		cfg.WriteTimeout = 30 * time.Second
		cfg.ClientFoundRows = true // Match SQLite RowsAffected even for unchanged fields.
		if err := cfg.Apply(mysql.Charset("utf8mb4", "utf8mb4_bin")); err != nil {
			return nil, err
		}
		connector, err := mysql.NewConnector(cfg)
		if err != nil {
			return nil, err
		}
		db = sql.OpenDB(connector)
		db.SetConnMaxLifetime(3 * time.Minute)
	default:
		return nil, errors.New("DB_DRIVER must be sqlite or mariadb")
	}
	if err != nil {
		return nil, err
	}
	// Existing transactions assume one writer per application instance.
	db.SetMaxOpenConns(1)
	if err := db.Ping(); err != nil {
		db.Close()
		return nil, fmt.Errorf("database connection: %w", err)
	}
	if err := migrate(db); err != nil {
		db.Close()
		return nil, fmt.Errorf("database setup: %w", err)
	}
	return db, nil
}

func mariaDB(db *sql.DB) bool {
	_, ok := db.Driver().(*mysql.MySQLDriver)
	return ok
}

func migrateMariaDB(db *sql.DB) error {
	// The embedded DDL contains only simple statements, no routines or delimiters.
	for i, stmt := range strings.Split(mariaSchema, ";") {
		if strings.TrimSpace(stmt) == "" {
			continue
		}
		if _, err := db.Exec(stmt); err != nil {
			return fmt.Errorf("MariaDB statement %d: %w", i+1, err)
		}
	}
	return nil
}

// Columns are internal SQL identifiers only. No user data is interpolated.
func (a *App) upsert(keys string, columns ...string) string {
	maria := mariaDB(a.db)
	if len(columns) == 0 {
		if maria {
			first, _, _ := strings.Cut(keys, ",")
			return " ON DUPLICATE KEY UPDATE " + first + "=VALUES(" + first + ")"
		}
		return " ON CONFLICT(" + keys + ") DO NOTHING"
	}
	updates := make([]string, len(columns))
	for i, col := range columns {
		if maria {
			updates[i] = col + "=VALUES(" + col + ")"
		} else {
			updates[i] = col + "=excluded." + col
		}
	}
	if maria {
		return " ON DUPLICATE KEY UPDATE " + strings.Join(updates, ",")
	}
	return " ON CONFLICT(" + keys + ") DO UPDATE SET " + strings.Join(updates, ",")
}

func (a *App) eligibleCondition() string {
	const base = "suspended_at=0 AND email_verified=1 AND paid=1 AND card_status='approved' AND gender<>'' AND seeking<>'' AND "
	if mariaDB(a.db) {
		return base + "CHAR_LENGTH(intro)>=20 AND JSON_LENGTH(hobbies)>=2"
	}
	return base + "length(intro)>=20 AND json_array_length(hobbies)>=2"
}

func (a *App) matchableCondition() string {
	return "matching_enabled=1 AND " + a.eligibleCondition()
}

func (a *App) health(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 3*time.Second)
	defer cancel()
	if err := a.db.PingContext(ctx); err != nil {
		fail(w, 503, "数据库暂不可用")
		return
	}
	send(w, 200, map[string]bool{"ok": true})
}
