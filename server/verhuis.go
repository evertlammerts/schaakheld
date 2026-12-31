package main

import (
	"bufio"
	"crypto/subtle"
	"encoding/json"
	"errors"
	"io"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"time"
)

// Een verhuisdoos draagt alles wat een apparaat heeft naar het eigen adres van
// de app: versleuteld, een keer geschreven, en weg zodra het nieuwe adres hem
// claimt door hem te wissen. Id, sleutel en zegel komen uit een code die de
// server nooit ziet.

const (
	verhuisMap     = "verhuis"
	verhuisTTL     = 24 * time.Hour
	maxVerhuisBlob = 4 << 20
)

type doosEntry struct {
	hash string
	tot  time.Time
}

// Op schijf staat eerst een kopregel met wat in het geheugen staat, dan de
// versleutelde bytes: een start leest alleen de koppen, en lezen stroomt de
// rest zonder hem in het geheugen te houden.
type doosKop struct {
	Tot  int64  `json:"tot"`
	Hash string `json:"hash"`
}

// alleen aangeroepen met een id dat idRe doorstond, dus de naam blijft in de map
func (s *server) doosPad(id string) string {
	return filepath.Join(s.cfg.dataDir, verhuisMap, id)
}

func (s *server) dozenNu() int {
	s.mu.Lock()
	defer s.mu.Unlock()
	return len(s.dozen)
}

func leesDoosKop(r *bufio.Reader) (k doosKop, n int, ok bool) {
	regel, err := r.ReadSlice('\n')
	if err != nil || json.Unmarshal(regel, &k) != nil || k.Tot <= 0 || len(k.Hash) != len(dummyHash) {
		return k, 0, false
	}
	return k, len(regel), true
}

// laadDozen leest de koppen van de dozen die een vorige server op schijf liet.
// Wat geen geldige, levende doos is, gaat weg; een bestand dat niet te lezen
// is, blijft staan zonder mee te tellen.
func (s *server) laadDozen() error {
	dir := filepath.Join(s.cfg.dataDir, verhuisMap)
	items, err := os.ReadDir(dir)
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	now := s.cfg.now()
	for _, e := range items {
		if e.IsDir() {
			continue
		}
		pad := filepath.Join(dir, e.Name())
		if !idRe.MatchString(e.Name()) {
			os.Remove(pad)
			continue
		}
		f, err := os.Open(pad)
		if err != nil {
			s.m.opslag.plus("read")
			continue
		}
		k, _, ok := leesDoosKop(bufio.NewReaderSize(f, kopBytes))
		f.Close()
		tot := time.Unix(k.Tot, 0)
		if !ok || !now.Before(tot) {
			if os.Remove(pad) == nil && ok {
				s.m.dozen.plus("expired")
			}
			continue
		}
		// na een klok die terugsprong houdt een doos zijn plek nooit langer dan een dag
		if grens := now.Add(verhuisTTL); tot.After(grens) {
			tot = grens
		}
		s.dozen[e.Name()] = doosEntry{hash: k.Hash, tot: tot}
	}
	return nil
}

// een bestand dat niet weg wil, ruimt de volgende start op: dan is het verlopen
func (s *server) veegDozenLocked() {
	now := s.cfg.now()
	for id, d := range s.dozen {
		if now.Before(d.tot) {
			continue
		}
		delete(s.dozen, id)
		s.m.dozen.plus("expired")
		if err := os.Remove(s.doosPad(id)); err != nil && !errors.Is(err, os.ErrNotExist) {
			s.m.opslag.plus("write")
			log.Printf("doos wissen: %v", zonderPad(err))
		}
	}
}

// een verkeerde sleutel en een doos die er niet is, doorlopen dezelfde vergelijking
func (s *server) doosSleutelOKLocked(id, hash string) bool {
	d, ok := s.dozen[id]
	stored := dummyHash
	if ok {
		stored = d.hash
	}
	return subtle.ConstantTimeCompare([]byte(stored), []byte(hash)) == 1 && ok
}

// doosPastLocked weigert een PUT die geen plek heeft: een adres dat zijn
// dozen van vandaag op heeft krijgt 429, een id met een doos 409 en een volle
// tabel 503; de app zegt bij elk iets anders.
func (s *server) doosPastLocked(w http.ResponseWriter, id, adres string) bool {
	s.veegDozenLocked()
	if !s.adressen.past(quotaVerhuis, adres, s.cfg.now()) {
		s.m.quota.plus("boxes")
		http.Error(w, "te druk", http.StatusTooManyRequests)
		return false
	}
	if _, bestaat := s.dozen[id]; bestaat {
		http.Error(w, "bestaat al", http.StatusConflict)
		return false
	}
	if len(s.dozen) >= s.cfg.maxVerhuis {
		s.m.vol.plus("boxes")
		http.Error(w, "vol", http.StatusServiceUnavailable)
		return false
	}
	return true
}

// handleDoosPut zet een doos, een keer per id. Anders dan bij inwisselen
// pakt hij zijn plek voor hij de body leest: een doos kan 4 MiB zijn, en de
// plekken begrenzen hoeveel er tegelijk in het geheugen staan, terwijl de body
// van een inwissel een paar bytes is. Hij kijkt eerst of de doos past en leest
// pas dan; terwijl hij leest, kan een andere PUT de plek nemen, dus daarna
// kijkt hij opnieuw.
func (s *server) handleDoosPut(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	hash, ok := bearerHash(r)
	if !ok || !idRe.MatchString(id) {
		notFound(w)
		return
	}
	if !s.acquire(w, s.doosC) {
		return
	}
	defer func() { <-s.doosC }()
	time.Sleep(s.cfg.redeemDelay)
	adres := clientAdres(r)
	s.mu.Lock()
	past := s.doosPastLocked(w, id, adres)
	s.mu.Unlock()
	if !past {
		return
	}
	body, err := io.ReadAll(http.MaxBytesReader(onderliggend(w), r.Body, maxVerhuisBlob))
	var teGroot *http.MaxBytesError
	if errors.As(err, &teGroot) {
		s.m.dozen.plus("too_big")
		http.Error(w, "te groot", http.StatusRequestEntityTooLarge)
		return
	}
	if err != nil {
		http.Error(w, "afgebroken", http.StatusBadRequest)
		return
	}
	if len(body) == 0 {
		http.Error(w, "leeg", http.StatusBadRequest)
		return
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if !s.doosPastLocked(w, id, adres) {
		return
	}
	now := s.cfg.now()
	tot := time.Unix(now.Add(verhuisTTL).Unix(), 0)
	kop, _ := json.Marshal(doosKop{Tot: tot.Unix(), Hash: hash})
	err = os.MkdirAll(filepath.Dir(s.doosPad(id)), 0o700)
	if err == nil {
		err = s.schrijfAtomisch(s.doosPad(id), append(append(kop, '\n'), body...))
	}
	if err != nil {
		s.m.opslag.plus("write")
		log.Printf("doos schrijven: %v", zonderPad(err))
		http.Error(w, "opslag mislukt", http.StatusInternalServerError)
		return
	}
	s.dozen[id] = doosEntry{hash: hash, tot: tot}
	s.adressen.tel(quotaVerhuis, adres, now)
	s.m.dozen.plus("stored")
	w.WriteHeader(http.StatusNoContent)
}

func (s *server) handleDoosGet(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	hash, ok := bearerHash(r)
	if !ok || !idRe.MatchString(id) {
		notFound(w)
		return
	}
	s.mu.Lock()
	s.veegDozenLocked()
	ok = s.doosSleutelOKLocked(id, hash)
	// open onder het slot: een claim daarna laat het geopende bestand leesbaar
	f, err := os.Open(s.doosPad(id))
	s.mu.Unlock()
	if err == nil {
		defer f.Close()
	}
	if !ok || err != nil {
		notFound(w)
		return
	}
	br := bufio.NewReaderSize(f, kopBytes)
	_, n, ok := leesDoosKop(br)
	st, err := f.Stat()
	if !ok || err != nil {
		notFound(w)
		return
	}
	w.Header().Set("Content-Type", "application/octet-stream")
	w.Header().Set("Content-Length", strconv.FormatInt(st.Size()-int64(n), 10))
	io.Copy(w, br)
}

// handleDoosDelete claimt een doos: 200 alleen voor wie hem weghaalde, zodat
// van het oude adres dat terugneemt en het nieuwe dat binnenhaalt er een wint.
// De claim heeft eigen plekken: een trage PUT houdt hem niet op.
func (s *server) handleDoosDelete(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	hash, ok := bearerHash(r)
	if !ok || !idRe.MatchString(id) {
		notFound(w)
		return
	}
	if !s.acquire(w, s.claimC) {
		return
	}
	defer func() { <-s.claimC }()
	time.Sleep(s.cfg.redeemDelay)
	s.mu.Lock()
	defer s.mu.Unlock()
	s.veegDozenLocked()
	if !s.doosSleutelOKLocked(id, hash) {
		notFound(w)
		return
	}
	if err := os.Remove(s.doosPad(id)); err != nil && !errors.Is(err, os.ErrNotExist) {
		s.m.opslag.plus("write")
		log.Printf("doos wissen: %v", zonderPad(err))
		http.Error(w, "opslag mislukt", http.StatusInternalServerError)
		return
	}
	delete(s.dozen, id)
	s.m.dozen.plus("claimed")
	w.WriteHeader(http.StatusOK)
}
