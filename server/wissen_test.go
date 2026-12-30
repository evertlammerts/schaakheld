package main

import (
	"fmt"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

// Een gezin wist zijn profiel met de toegangssleutel. Een verkeerde of
// ontbrekende sleutel, een onbekend id, een verlopen profiel en het geheim
// van het account zelf geven hetzelfde 404 als bij het lezen, en laten het
// profiel staan.
func TestProfielWissen(t *testing.T) {
	s, klok := newTestServer(t, func(c *config) { c.maxAccounts = 2 })
	id, ander := "a1b2c3d4e5f6a7b8", "b1b2c3d4e5f6a7b8"
	toegang := "de-nieuwe-toegang-is-ook-lang-genoeg"
	if w := do(t, s, "PUT", "/v1/profile/"+id, testSecret, []byte("blob")); w.Code != 204 {
		t.Fatalf("aanmaken: status %d", w.Code)
	}
	if w := do(t, s, "POST", "/v1/profile/"+id+"/toegang", testSecret, toegangBody(toegang)); w.Code != 204 {
		t.Fatalf("overzetten: status %d", w.Code)
	}
	if w := do(t, s, "PUT", "/v1/profile/"+ander, toegang+"-van-de-ander", []byte("blob")); w.Code != 204 {
		t.Fatalf("een tweede profiel: status %d", w.Code)
	}
	staatNog := func(wat string) {
		t.Helper()
		if w := do(t, s, "GET", "/v1/profile/"+id, toegang, nil); w.Code != 200 || w.Body.String() != "blob" {
			t.Errorf("%s: het profiel is weg of veranderd (status %d)", wat, w.Code)
		}
	}
	for _, g := range []struct{ wat, pad, auth string }{
		{"zonder sleutel", "/v1/profile/" + id, ""},
		{"met een verkeerde sleutel", "/v1/profile/" + id, "een-verkeerd-maar-lang-genoeg-secret"},
		{"met het geheim van het account, dat de server niet meer kent", "/v1/profile/" + id, testSecret},
		{"met de sleutel van een ander profiel", "/v1/profile/" + id, toegang + "-van-de-ander"},
		{"van een onbekend id", "/v1/profile/c1b2c3d4e5f6a7b8", toegang},
		{"met een id met een punt", "/v1/profile/..%2fx", toegang},
	} {
		if w := do(t, s, "DELETE", g.pad, g.auth, nil); w.Code != 404 {
			t.Errorf("%s: status %d, wil 404", g.wat, w.Code)
		}
		staatNog(g.wat)
	}
	if s.accounts != 2 {
		t.Fatalf("na de mislukte pogingen %d profielen, wil 2", s.accounts)
	}

	if w := do(t, s, "DELETE", "/v1/profile/"+id, toegang, nil); w.Code != 204 {
		t.Fatalf("wissen: status %d, wil 204", w.Code)
	}
	if profielBestaatOpSchijf(t, s.cfg.dataDir, id) {
		t.Error("het bestand staat nog op schijf")
	}
	if w := do(t, s, "GET", "/v1/profile/"+id, toegang, nil); w.Code != 404 {
		t.Errorf("lezen na het wissen: status %d, wil 404", w.Code)
	}
	if w := do(t, s, "DELETE", "/v1/profile/"+id, toegang, nil); w.Code != 404 {
		t.Errorf("nog eens wissen: status %d, wil 404", w.Code)
	}
	if s.accounts != 1 {
		t.Errorf("na het wissen %d profielen, wil 1", s.accounts)
	}
	// de plek is vrij: het volle tabeltje (twee) neemt weer een nieuw profiel aan
	if w := do(t, s, "PUT", "/v1/profile/c1b2c3d4e5f6a7b8", testSecret, []byte("nieuw")); w.Code != 204 {
		t.Errorf("een nieuw profiel op de vrijgekomen plek: status %d, wil 204", w.Code)
	}
	if w := do(t, s, "PUT", "/v1/profile/d1b2c3d4e5f6a7b8", testSecret, []byte("nieuw")); w.Code != 404 {
		t.Errorf("een derde profiel in een tabel van twee: status %d, wil 404", w.Code)
	}

	klok.advance(profielTTL + time.Hour)
	if w := do(t, s, "DELETE", "/v1/profile/"+ander, toegang+"-van-de-ander", nil); w.Code != 404 {
		t.Errorf("een verlopen profiel wissen: status %d, wil 404", w.Code)
	}
}

// Een profiel dat nog onder het geheim van het account staat, wist alleen met
// dat geheim: de server weet niet welke van de twee sleutels het is.
func TestProfielWissenDraagtDeSleutelDieErStaat(t *testing.T) {
	s, _ := newTestServer(t, nil)
	id := "a1b2c3d4e5f6a7b8"
	do(t, s, "PUT", "/v1/profile/"+id, testSecret, []byte("blob"))
	if w := do(t, s, "DELETE", "/v1/profile/"+id, "een-verkeerd-maar-lang-genoeg-secret", nil); w.Code != 404 {
		t.Errorf("verkeerde sleutel: status %d", w.Code)
	}
	if w := do(t, s, "DELETE", "/v1/profile/"+id, testSecret, nil); w.Code != 204 {
		t.Errorf("de sleutel die erstaat: status %d, wil 204", w.Code)
	}
}

// De browser vraagt DELETE eerst bij een preflight van een van de origins van
// de app, en een andere origin krijgt niets.
func TestProfielWissenPreflight(t *testing.T) {
	s, _ := newTestServer(t, nil)
	for _, o := range []string{"https://evert.lammerts.online", "schaakheld://app"} {
		req := doPreflight(s, "/v1/profile/a1b2c3d4e5f6a7b8", o, "DELETE")
		if req.Code != 204 || !strings.Contains(req.Header().Get("Access-Control-Allow-Methods"), "DELETE") ||
			req.Header().Get("Access-Control-Allow-Origin") != o {
			t.Errorf("preflight van %s: status %d, methods %q, ACAO %q", o, req.Code,
				req.Header().Get("Access-Control-Allow-Methods"), req.Header().Get("Access-Control-Allow-Origin"))
		}
	}
	if w := doPreflight(s, "/v1/profile/a1b2c3d4e5f6a7b8", "https://elders.example", "DELETE"); w.Code != 403 ||
		w.Header().Get("Access-Control-Allow-Methods") != "" {
		t.Errorf("een andere origin: status %d, methods %q", w.Code, w.Header().Get("Access-Control-Allow-Methods"))
	}
}

// Wissen deelt het venster van de nieuwe profielen per adres: elke poging die
// mislukt telt mee, en een adres dat zijn pogingen op heeft, krijgt 404 ook
// met de goede sleutel. Een gelukte poging telt niet, en een ander adres
// merkt niets.
func TestProfielWissenQuota(t *testing.T) {
	s, klok := newTestServer(t, func(c *config) { c.perAdres.Profielen = 3 })
	ip, id := "203.0.113.1", "a1b2c3d4e5f6a7b8"
	do(t, s, "PUT", "/v1/profile/"+id, testSecret, []byte("blob"))
	wis := func(adres, auth string) int {
		return doVan(s, "DELETE", "/v1/profile/"+id, adres, auth, nil).Code
	}
	for i := 0; i < 3; i++ {
		if c := wis(ip, "een-verkeerd-maar-lang-genoeg-secret"); c != 404 {
			t.Fatalf("verkeerde sleutel %d: status %d", i, c)
		}
	}
	scrape(t, s).wil(t, meetSleutel("schaakheld_quota_refused_total", "kind", "accounts"), 0)
	if c := wis(ip, testSecret); c != 404 {
		t.Errorf("met de goede sleutel na drie pogingen: status %d, wil 404", c)
	}
	scrape(t, s).wil(t, meetSleutel("schaakheld_quota_refused_total", "kind", "accounts"), 1)
	if c := wis("203.0.113.2", testSecret); c != 204 {
		t.Errorf("een ander adres: status %d, wil 204", c)
	}
	klok.advance(24*time.Hour + time.Second)
	do(t, s, "PUT", "/v1/profile/"+id, testSecret, []byte("blob"))
	if c := wis(ip, testSecret); c != 204 {
		t.Errorf("na het venster: status %d, wil 204", c)
	}
	// een gelukte poging telt niet: drie keer wissen met succes laat de vierde toe
	for i := 0; i < 4; i++ {
		doVan(s, "PUT", "/v1/profile/"+id, fmt.Sprintf("198.51.100.%d", i), testSecret, []byte("blob"))
		if c := wis("203.0.113.3", testSecret); c != 204 {
			t.Fatalf("gelukt wissen %d: status %d", i, c)
		}
	}
}

func doPreflight(s *server, pad, origin, methode string) *httptest.ResponseRecorder {
	req := httptest.NewRequest("OPTIONS", pad, nil)
	req.Header.Set("Origin", origin)
	req.Header.Set("Access-Control-Request-Method", methode)
	req.Header.Set("Access-Control-Request-Headers", "authorization")
	w := httptest.NewRecorder()
	s.ServeHTTP(w, req)
	return w
}
