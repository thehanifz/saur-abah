# AGENTS.md — `saur-abah`

Pintu masuk untuk semua AI. Baca [panduan-muse.md](panduan-muse.md) lebih dulu, lalu dokumen sesuai tugas.

## Sumber acuan per topik
Jika dua dokumen berbeda, ikuti sumber di tabel ini. Perilaku kode adalah penentu terakhir; laporkan perbedaannya.

| Topik | Acuan |
| :--- | :--- |
| Batas hardware | [system_constraints_hardware_guardrails.md](system_constraints_hardware_guardrails.md) |
| Karakter | [character_lock.md](character_lock.md) |
| Struktur naskah dan setelan suara | [pengaturan_generate_naskah_dan_voice.md](pengaturan_generate_naskah_dan_voice.md) |
| Penulisan dialog | [skill_voice_director_tts.md](skill_voice_director_tts.md) |
| Tampilan dan gerak | [DESIGN.md](DESIGN.md), [editorial-svg-motion](.agents/skills/editorial-svg-motion/SKILL.md) |
| Susunan visual dan beat | [skill_visual_director.md](skill_visual_director.md) |
| Arsitektur pipeline | [prd_cerita_dari_abah.md](prd_cerita_dari_abah.md) |
| Kaggle | [kaggle-burst-operations](.agents/skills/kaggle-burst-operations/SKILL.md), [reset antrean](.agents/rules/kaggle-queue-reset.md) |

## Skill pendukung (pakai bila relevan)
- [design-md-generator](.agents/skills/design-md-generator/SKILL.md): membuat atau memperbarui `DESIGN.md`.
- [remotion-markup](.agents/skills/remotion-markup/SKILL.md), [remotion-captions](.agents/skills/remotion-captions/SKILL.md), [remotion-elements](.agents/skills/remotion-elements/SKILL.md): referensi Remotion umum. Proyek memakai versi 4.0.242.
