package plugins

import (
	"encoding/json"
	"fmt"
	"strconv"
	"strings"
)

func validateServer(owner string, server *Server) error {
	if err := validateRelativePath(server.Command); err != nil {
		return fmt.Errorf("%s server command: %w", owner, err)
	}
	switch server.Transport {
	case "", "stdio":
	case "tcp":
		return fmt.Errorf("%s server transport tcp is not supported (use stdio)", owner)
	default:
		return fmt.Errorf("%s server transport %q is unsupported", owner, server.Transport)
	}
	for _, arg := range server.Args {
		if strings.ContainsRune(arg, '\x00') {
			return fmt.Errorf("%s server arg contains a NUL byte", owner)
		}
	}
	return nil
}

func validateFields(owner string, fields []Field) error {
	if len(fields) > MaxFields {
		return fmt.Errorf("%s has too many fields (max %d)", owner, MaxFields)
	}
	seen := make(map[string]bool, len(fields))
	for i := range fields {
		f := &fields[i]
		if !fieldPattern.MatchString(f.Key) {
			return fmt.Errorf("%s field key %q is invalid", owner, f.Key)
		}
		if seen[f.Key] {
			return fmt.Errorf("%s duplicate field key %q", owner, f.Key)
		}
		seen[f.Key] = true
		if strings.TrimSpace(f.Label) == "" || len(f.Label) > 120 {
			return fmt.Errorf("%s field %q label is required", owner, f.Key)
		}
		switch f.Type {
		case "text", "textarea", "boolean", "number", "select":
		default:
			return fmt.Errorf("%s field %q has unsupported type %q", owner, f.Key, f.Type)
		}
		if f.Type == "select" {
			if len(f.Options) == 0 || len(f.Options) > MaxOptions {
				return fmt.Errorf("%s field %q must declare 1-%d options", owner, f.Key, MaxOptions)
			}
			for _, opt := range f.Options {
				if strings.TrimSpace(opt.Label) == "" || opt.Value == "" {
					return fmt.Errorf("%s field %q has an invalid option", owner, f.Key)
				}
			}
		} else if len(f.Options) > 0 {
			return fmt.Errorf("%s field %q options are only valid for select fields", owner, f.Key)
		}
		if f.Min != nil && f.Max != nil && *f.Min > *f.Max {
			return fmt.Errorf("%s field %q min must be <= max", owner, f.Key)
		}
		if f.Type == "number" && (f.Min != nil || f.Max != nil) && f.Default != nil {
			num, ok := toFloat(f.Default)
			if !ok {
				return fmt.Errorf("%s field %q default must be numeric", owner, f.Key)
			}
			if f.Min != nil && num < *f.Min || f.Max != nil && num > *f.Max {
				return fmt.Errorf("%s field %q default is out of range", owner, f.Key)
			}
		}
		if f.Default != nil {
			if err := validateDefault(owner, f); err != nil {
				return err
			}
		}
	}
	return nil
}

func validateDefault(owner string, f *Field) error {
	switch f.Type {
	case "text", "textarea", "select":
		value, ok := f.Default.(string)
		if !ok {
			return fmt.Errorf("%s field %q default must be a string", owner, f.Key)
		}
		if f.Type == "select" {
			valid := false
			for _, opt := range f.Options {
				if opt.Value == value {
					valid = true
					break
				}
			}
			if !valid {
				return fmt.Errorf("%s field %q default is not one of its options", owner, f.Key)
			}
		}
	case "boolean":
		if _, ok := f.Default.(bool); !ok {
			return fmt.Errorf("%s field %q default must be a boolean", owner, f.Key)
		}
	case "number":
		if _, ok := toFloat(f.Default); !ok {
			return fmt.Errorf("%s field %q default must be numeric", owner, f.Key)
		}
	}
	return nil
}

func toFloat(value any) (float64, bool) {
	switch number := value.(type) {
	case float64:
		return number, true
	case int:
		return float64(number), true
	case int64:
		return float64(number), true
	case json.Number:
		parsed, err := strconv.ParseFloat(string(number), 64)
		return parsed, err == nil
	default:
		return 0, false
	}
}
