package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)


// De bestandsnaam van een profiel is zijn id, en dat id hoort met geen
// adres in een log te staan.
func TestProfielLezenFoutLogtGeenId(t *testing.T) {
	s, _ := newTestServer(t, nil)
	const id = "a1b2c3d4e5f6a7b8"
	if err := os.Mkdir(filepath.Join(s.cfg.dataDir, id+".json"), 0o755); err != nil {
		t.Fatal(err)
	}
	buf := vangLog(t)
	for _, c := range []struct{ methode, pad string }{
		{"GET", "/v1/profile/" + id},
		{"PUT", "/v1/profile/" + id},
		{"POST", "/v1/profile/" + id + "/toegang"},
	} {
		body := []byte("blob")
		if strings.HasSuffix(c.pad, "toegang") {
			body = jsonBody(t, map[string]string{"toegang": "een-nieuwe-sleutel-van-genoeg-tekens"})
		}
		if w := do(t, s, c.methode, c.pad, testSecret, body); w.Code != 500 {
			t.Fatalf("%s: status %d, wil 500", c.methode, w.Code)
		}
	}
	if !strings.Contains(buf.String(), "profiel lezen") {
		t.Fatalf("de fout is niet gelogd: %q", buf.String())
	}
	if strings.Contains(buf.String(), id) {
		t.Fatalf("het id staat in de log: %q", buf.String())
	}
}

func TestProfielSchrijvenFoutLogtGeenId(t *testing.T) {
	if os.Geteuid() == 0 {
		t.Skip("root mag in een map zonder schrijfrechten schrijven")
	}
	s, _ := newTestServer(t, nil)
	const id = "a1b2c3d4e5f6a7b8"
	if w := do(t, s, "PUT", "/v1/profile/"+id, testSecret, []byte("blob")); w.Code != 204 {
		t.Fatalf("eerste PUT: status %d", w.Code)
	}
	if err := os.Chmod(s.cfg.dataDir, 0o500); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { os.Chmod(s.cfg.dataDir, 0o700) })
	buf := vangLog(t)
	if w := do(t, s, "PUT", "/v1/profile/"+id, testSecret, []byte("blob2")); w.Code != 500 {
		t.Fatalf("PUT: status %d, wil 500", w.Code)
	}
	body := jsonBody(t, map[string]string{"toegang": "een-nieuwe-sleutel-van-genoeg-tekens"})
	if w := do(t, s, "POST", "/v1/profile/"+id+"/toegang", testSecret, body); w.Code != 500 {
		t.Fatalf("toegang: status %d, wil 500", w.Code)
	}
	if n := strings.Count(buf.String(), "profiel schrijven"); n != 2 {
		t.Fatalf("wil twee schrijffouten in de log, kreeg %d: %q", n, buf.String())
	}
	if strings.Contains(buf.String(), id) {
		t.Fatalf("het id staat in de log: %q", buf.String())
	}
}

func TestProfielVeegLogtGeenId(t *testing.T) {
	s, clk := newTestServer(t, nil)
	const id = "a1b2c3d4e5f6a7b8"
	if err := os.Mkdir(filepath.Join(s.cfg.dataDir, id+".json"), 0o755); err != nil {
		t.Fatal(err)
	}
	buf := vangLog(t)
	clk.advance(2 * profielVeegElke)
	s.mu.Lock()
	s.veegProfielenLocked()
	s.mu.Unlock()
	if strings.Contains(buf.String(), id) {
		t.Fatalf("het id staat in de log: %q", buf.String())
	}
}
