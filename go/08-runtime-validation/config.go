package validation

import (
	"errors"
	"fmt"
	"net/url"
	"strconv"
)

// Config は環境変数から作る設定。
type Config struct {
	Port        int
	DatabaseURL *url.URL
	LogLevel    string
	Debug       bool
}

// LoadConfig は lookup（本番では os.LookupEnv）で環境変数を読み、変換と検証をする。
// 見つけた問題はまとめて返す。
func LoadConfig(lookup func(string) (string, bool)) (Config, error) {
	cfg := Config{Port: 3000, LogLevel: "info"}
	var errs []error

	if v, ok := lookup("PORT"); ok {
		port, err := strconv.Atoi(v)
		switch {
		case err != nil:
			errs = append(errs, fmt.Errorf("PORT: %w", err))
		case port < 1 || port > 65535:
			errs = append(errs, fmt.Errorf("PORT: %d は 1〜65535 の外", port))
		default:
			cfg.Port = port
		}
	}

	if v, ok := lookup("DATABASE_URL"); !ok {
		errs = append(errs, errors.New("DATABASE_URL: ない"))
	} else if u, err := url.Parse(v); err != nil {
		errs = append(errs, fmt.Errorf("DATABASE_URL: %w", err))
	} else if u.Scheme != "postgres" && u.Scheme != "postgresql" {
		errs = append(errs, fmt.Errorf("DATABASE_URL: scheme %q は postgres ではない", u.Scheme))
	} else {
		cfg.DatabaseURL = u
	}

	if v, ok := lookup("LOG_LEVEL"); ok {
		switch v {
		case "debug", "info", "warn", "error":
			cfg.LogLevel = v
		default:
			errs = append(errs, fmt.Errorf("LOG_LEVEL: %q は debug / info / warn / error のどれでもない", v))
		}
	}

	if v, ok := lookup("DEBUG"); ok {
		debug, err := strconv.ParseBool(v)
		if err != nil {
			errs = append(errs, fmt.Errorf("DEBUG: %w", err))
		} else {
			cfg.Debug = debug
		}
	}

	if err := errors.Join(errs...); err != nil {
		return Config{}, err
	}
	return cfg, nil
}
