# SPDX-License-Identifier: GPL-3.0-or-later
"""Import compatible 0.9.0 patches from the pinned Helm checkout."""
from pathlib import Path
import json
import math

# Append-only order. Existing MOD pedalboards store the preset URIs.
PATCHES = [
    "CM Grit Bass", "CM Subsine", "MT Filtered Bass 1", "SF Bass Picked",
    "SF Contrabass", "SF Double Bass",
    "COA Hard Bass 1", "COA Hard Bass 2", "COA Hard Bass 3",
    "COA Hard Bass 4", "COA Hard Bass 5", "COA Hard Bass 6",
    "COA Terror Bass 1", "COA Terror Bass 2", "COA Terror Bass 4",
    "COA Timpani Digital Bass",
]
SOURCE = ("https://github.com/mtytel/helm/tree/"
          "abdedd527e6e1cf86636f0f1e8a3e75b06ed166a/patches/Factory%20Presets")
# Helm's master volume follows a quadratic curve. Gain-match the 48 kHz
# renders of notes 23, 28, 43 and 55 to ~0.022 RMS, leaving synthesis intact.
TRIM = {
    "CM Grit Bass": 0.3616,
    "CM Subsine": 0.2857,
    "COA Hard Bass 1": 0.3269,
    "COA Hard Bass 2": 0.2930,
    "COA Hard Bass 3": 0.3160,
    "COA Hard Bass 4": 0.3165,
    "COA Hard Bass 5": 0.2990,
    "COA Hard Bass 6": 0.3571,
    "COA Terror Bass 1": 0.3962,
    "COA Terror Bass 2": 0.4017,
    "COA Terror Bass 4": 0.4107,
    "COA Timpani Digital Bass": 0.4438,
    "MT Filtered Bass 1": 0.2967,
    "SF Bass Picked": 0.3250,
    "SF Contrabass": 0.4515,
    "SF Double Bass": 0.4003,
}
SWITCH = ["Off", "On"]

# Adjustments made on the Dwarf after converting Helm controls to LV2 units.
# Leave the board's clock and tempo alone when switching sounds.
LIVE_SETTINGS = {
    "CM Grit Bass": dict(
        filter_on=1, cut=94.64821625, res=0.28392899, sweep=2.31428599,
        filter_drive=1.31428599, filter_blend=0.182143,
        distortion_drive=6.42857122, space=0.02375, level=0.39107099,
        morph_mode=1,
    ),
    "CM Diddly": dict(morph_mode=2, morph_amount=100),
    "CM Supersaw": dict(morph_mode=2),
    "OZ Platinum": dict(morph_mode=2),
    "SF Clarinet": dict(morph_mode=2),
}


def extra_ports(waves):
    return [
        ("osc_1_volume", "Osc 1 Level", 0, 1, .5477225575),
        ("osc_1_transpose", "Osc 1 Transpose (st)", -48, 48, 0, True),
        ("osc_1_tune", "Osc 1 Tune (ct)", -100, 100, 0),
        ("osc_1_unison_voices", "Osc 1 Unison", 1, 15, 1, True),
        ("osc_1_unison_detune", "Osc 1 Spread (ct)", 0, 100, 10),
        ("unison_1_harmonize", "Osc 1 Harmonize", 0, 1, 0, SWITCH),
        ("osc_2_offset", "Osc 2 Transpose (st)", -24, 24, 0, True),
        ("osc_2_unison_voices", "Osc 2 Unison", 1, 15, 1, True),
        ("osc_2_unison_detune", "Osc 2 Spread (ct)", 0, 100, 10),
        ("unison_2_harmonize", "Osc 2 Harmonize", 0, 1, 0, SWITCH),
        ("sub_waveform", "Sub Wave", 0, 10, 2, waves),
        ("sub_octave", "Low Sub", 0, 1, 0, SWITCH),
        ("sub_shuffle", "Sub Shuffle", 0, 1, 0),
        ("noise_volume", "Noise", 0, 1, 0),
        ("osc_feedback_amount", "Feedback", -1, 1, 0),
        ("osc_feedback_transpose", "Feedback Transpose (st)", -24, 24, 0, True),
        ("osc_feedback_tune", "Feedback Tune (ct)", -100, 100, 0),
        ("filter_on", "Filter", 0, 1, 1, SWITCH),
        ("filter_drive", "Filter Drive (dB)", -12, 20, 0),
        ("keytrack", "Key Tracking", -1, 1, 0),
        ("fil_attack", "Filter Attack (ms)", 0, 4000, 0),
        ("fil_sustain", "Filter Sustain", 0, 1, 0),
        ("fil_release", "Filter Release (ms)", 0, 4000, 2250),
        ("amp_decay", "Amp Decay (ms)", 0, 4000, 2250),
        ("amp_sustain", "Amp Sustain", 0, 1, 1),
        ("legato", "Legato", 0, 1, 0, SWITCH),
        ("portamento_type", "Glide", 0, 2, 0, ["Off", "Auto", "On"]),
        ("portamento", "Glide (ms/oct)", 1.953125, 500, 7.8125),
        ("distortion_on", "Distortion", 0, 1, 0, SWITCH),
        ("distortion_drive", "Distortion Drive (dB)", -30, 30, 0),
        ("delay_on", "Delay", 0, 1, 0, SWITCH),
        ("delay_frequency", "Delay Time (ms)", 31.25, 4000, 250),
        ("delay_feedback", "Delay Feedback", -.98, .98, .4),
        ("delay_dry_wet", "Delay Mix", 0, 1, .5),
        ("reverb_feedback", "Reverb Feedback", .8, .999, .9),
        ("reverb_damping", "Reverb Damping", 0, 1, .5),
    ]


# Helm source folder, original stem, output coefficient. Never sort this list.
ADDITIONS = [
    ("Bass", "CM Diddly", 0.3171),
    ("Bass", "COA Hard Bass 11", 0.3157),
    ("Arp", "CM Kleer Arp", 0.5512),
    ("Arp", "SF Arp 1", 0.3356),
    ("Chip", "COA Random Chip Bass", 0.4369),
    ("SFX", "COA Digital Cello Arp", 0.3983),
    ("Keys", "SF Brass Soft Stutter", 0.6077),
    ("Bass", "COA Terror Bass 3", 0.4388),
    ("Lead", "CM Monstah Lead", 0.3558),
    ("Lead", "CM Supersaw", 0.3752),
    ("Lead", "COA Hard Lead 1", 0.2944),
    ("Lead", "OZ Gold", 0.4297),
    ("Lead", "OZ Platinum", 0.3969),
    ("Lead", "SF Clarinet", 0.4948),
    ("Lead", "SF Pizz", 0.5842),
    # Match the sustained level after the 1.83 s attack.
    ("Pad", "COA Crispy Pad Organ", 0.5260),
    ("Pad", "MT Stuck in the Basement", 0.2984),
    ("Pad", "SF OSC 2", 0.5555),
    ("Keys", "CM Bells", 0.6492),
    ("Keys", "MT Toy Piano", 0.5210),
    ("Keys", "OZ Homebase", 0.4770),
    ("Keys", "OZ Prarie", 0.5060),
    ("Keys", "SF Brass Soft", 0.6128),
    ("Keys", "SF Celesta", 0.5756),
]


def import_motion(s, values):
    values["beats_per_minute"] = s["beats_per_minute"] * 60
    values["stutter_tempo"] = s["stutter_tempo"] - 6
    values["step_smoothing"] = s["step_smoothing"] * 1000
    for name in ("mono_lfo_1", "mono_lfo_2", "poly_lfo", "step", "arp",
                 "stutter", "stutter_resample"):
        key = name + "_frequency"
        values[key] = 2 ** s[key]
    for key in ("mod_attack", "mod_decay", "mod_release"):
        values[key] = 1000 * s[key] ** 2
    for key in ("mono_lfo_1_retrigger", "mono_lfo_2_retrigger", "step_sequencer_retrigger"):
        # Fast's live clock runs continuously in transport mode.
        values[key] = int(s[key] == 1)
    for route in s["modulations"]:
        src, dst = route["source"], route["destination"]
        if (src, dst) == ("fil_envelope", "cutoff"):
            values["sweep"] += route["amount"]
            continue
        # Reject any route the Fast matrix cannot reproduce.
        column = {"mono_lfo_1":"lfo1", "mono_lfo_2":"lfo2", "poly_lfo":"poly",
                  "mod_envelope":"mod", "step_sequencer":"steps"}[src]
        row = {"cutoff":"cut", "resonance":"res", "cross_modulation":"cross"}[dst]
        key = f"mx_{row}_{column}"
        values[key] = values.get(key, 0) + route["amount"]


def import_bank(legacy, controls, directory):
    bank = Path("../patches/Factory Presets")
    credits = ["Helm / Factory Presets", SOURCE,
               "CC BY 4.0 • https://creativecommons.org/licenses/by/4.0/",
               "Adapted to LV2, monophonic JT Live tracking and output trim.",
               "Time and pitch controls are shown in ms, semitones and cents.", ""]
    sounds = []
    for folder, name, trim in [("Bass", name, TRIM[name]) for name in PATCHES] + ADDITIONS:
        patch = json.loads((bank / folder / (name + ".helm")).read_text())
        s = patch["settings"]
        assert patch["synth_version"] == "0.9.0" and not s["formant_on"]
        assert "creativecommons.org/licenses/by/4.0" in patch["license"]
        old = name in PATCHES
        if old:
            assert not s["modulations"] and not s["arp_on"] and not s["stutter_on"]
            assert not any(s[key] for key in ("filter_style", "filter_blend", "distortion_type"))
            assert s["distortion_mix"] == 1 and (not s["delay_on"] or not s["delay_sync"])
        credits.extend([folder + "/" + name + " • " + patch["author"], patch["license"]])
        octave = min(2, max(-2, round(s["osc_2_transpose"] / 12)))
        values = dict(mode=3, voices=s["polyphony"], bend=s["pitch_bend_range"],
                      velocity=s["velocity_track"], wave1=s["osc_1_waveform"],
                      wave2=s["osc_2_waveform"], osc2=s["osc_2_volume"],
                      octave=octave, osc_2_offset=round(s["osc_2_transpose"]) - 12 * octave,
                      tune=s["osc_2_tune"] * 100, sub=s["sub_volume"],
                      cross=s["cross_modulation"] * 2, cut=s["cutoff"],
                      res=s["resonance"], sweep=s["fil_env_depth"],
                      space=s["reverb_dry_wet"] if s["reverb_on"] else 0,
                      level=s["volume"] * trim,
                      portamento=1000 * 2 ** s["portamento"],
                      delay_frequency=1000 * 2 ** -s["delay_frequency"])
        for dst, src in (("attack","amp_attack"), ("release","amp_release"),
                         ("decay","fil_decay"), ("amp_decay","amp_decay"),
                         ("fil_attack","fil_attack"), ("fil_release","fil_release")):
            values[dst] = 1000 * s[src] ** 2
        for key in ("osc_1_tune", "osc_feedback_tune"):
            values[key] = s[key] * 100
        if not old:
            import_motion(s, values)
        values.update(LIVE_SETTINGS.get(name, {}))
        for port in (legacy if old else controls):
            key, _, lo, hi, default = port[:5]
            if key not in values:
                values[key] = s.get(key, default)
            if len(port) == 6:
                assert math.isclose(values[key], round(values[key]), abs_tol=1e-4)
                values[key] = round(values[key])
            if not lo <= values[key] <= hi:
                adjusted = max(lo, min(hi, values[key]))
                if abs(values[key] - adjusted) > 1e-4:
                    print("Adjusted", name, key, values[key], adjusted)
                    assert not old and key in ("voices", "decay", "amp_decay", "fil_release",
                                               "space", "stutter_frequency"), (name, key)
                    credits.append(f"{key} {values[key]:.4g} -> {adjusted}")
                values[key] = adjusted
        credits.append("")
        group = {"Bass":"Synth Bass", "Keys":"Keys", "Lead":"Lead Synth", "Pad":"Pad"}.get(folder)
        if folder != "Pad" and (s["stutter_on"] or s["arp_on"]):
            group = "Rhythmic"
        assert group, name
        sounds.append((name, values, group, patch["author"]))
    (directory / "FACTORY.txt").write_text("\n".join(credits))
    return sounds
