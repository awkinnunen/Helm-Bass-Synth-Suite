// SPDX-License-Identifier: GPL-3.0-or-later
#pragma once
#include "control-input-port-change-request.h"
#include "programs.hpp"

namespace hb {
// A program is audible at the MIDI frame. Control inputs belong to the host.
// Mirror the changed values back through MOD's optional request_change feature
// in small batches, keeping a local value until that control moves at the host.
struct ProgramChange {
    LV2_ControlInputPort_Change_Request host{};
    int last = -1;
    float target[count]{}, previous[count]{};
    bool overridden[count]{};
    Port pending[programSize]{};
    unsigned size = 0, cursor = 0;
    float start[2]{}, tail[2]{}, fade = 0;

    template<class Read>
    void select(unsigned pc, Read read) {
        last = int(pc);
        size = cursor = 0;
        for (unsigned i=0; i<programSize; ++i) {
            const auto port = programPorts[i];
            target[port] = programs[pc][i];
            previous[port] = read(port);
            overridden[port] = previous[port] != target[port];
            if (overridden[port]) pending[size++] = port;
        }
        // Dezipper an audible transition without delaying a note from silence.
        start[0] = tail[0];
        start[1] = tail[1];
        fade = (start[0] || start[1]) ? 1.f : 0.f;
    }

    template<class Read>
    void reconcile(Read read) {
        // A manual edit, automation or a preset recall also supersedes a
        // pending request. Never send the old program over a newer edit.
        unsigned kept = 0, sent = 0;
        for (unsigned i=0; i<size; ++i) {
            const auto port = pending[i];
            if (read(port) != previous[port]) {
                overridden[port] = false;
                continue;
            }
            pending[kept++] = port;
            if (i < cursor) ++sent;
        }
        size = kept;
        cursor = sent;
    }

    void publish() {
        if (!host.request_change) return;
        // The Dwarf queues a separate UI notification per changed port.
        for (unsigned n=0; n<8 && cursor<size; ++n) {
            const auto port = pending[cursor++];
            host.request_change(host.handle, port, target[port]);
        }
    }
};
}
