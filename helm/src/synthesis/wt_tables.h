// SPDX-License-Identifier: GPL-3.0-or-later
#pragma once
#include <cstdint>

namespace mopo { namespace wt {
// Defined once in helm_oscillators.cpp. Native plugin instances share only
// the immutable tables. Active banks, positions and ramps belong to each voice.
using Band = int16_t[8][257];
extern const Band data[4][6];
extern const int limits[6];

#ifdef HELM_BASS_WEB
// A reactor holds only the two active user selections. The audio worker
// fills them between render commands, before exposing a new selection.
inline Band user[2][6]{};
inline unsigned generation[2]{};
static_assert(sizeof(user[0])==24672);
#endif

inline const Band& band(int bank,int tier) {
#ifdef HELM_BASS_WEB
  if (bank>=4) return user[bank-4][tier];
#endif
  return data[bank][tier];
}
}} // namespace mopo::wt
