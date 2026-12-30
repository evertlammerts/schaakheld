package main

import "syscall"

// schijfTeKlein zegt of vrije ruimte niet volstaat voor een tabel vol profielen
// van de grootste soort.
func schijfTeKlein(vrij uint64, maxProfielen int) bool {
	return vrij < uint64(maxProfielen)*profielBytesMax
}

// vrijeSchijfruimte telt wat een gewone gebruiker onder de map nog kan schrijven.
func vrijeSchijfruimte(dir string) (uint64, error) {
	var st syscall.Statfs_t
	if err := syscall.Statfs(dir, &st); err != nil {
		return 0, err
	}
	return uint64(st.Bavail) * uint64(st.Bsize), nil
}
