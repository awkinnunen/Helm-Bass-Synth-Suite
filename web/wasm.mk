# SPDX-License-Identifier: GPL-3.0-or-later
CXX := $(SDK)/bin/clang++
CC := $(SDK)/bin/clang
OPT := -O3 -ffp-contract=off -fno-fast-math -fwrapv -DNDEBUG -MMD -MP -I$(LV2)
CXXOPT := $(OPT) -DHELM_BASS_WEB -I$(ROOT)/web -std=c++17 -fno-exceptions -DHELM_POOL_SIZE=21 -include cstdint -include limits -Ihelm/mopo/src -Ihelm/src/common -Ihelm/src/synthesis -Ihelm/dwarf
SRC := $(wildcard helm/mopo/src/*.cpp helm/src/synthesis/*.cpp) helm/src/common/helm_common.cpp helm/dwarf/plugin.cpp
OBJ := $(patsubst %.cpp,$(OUT)/objects/%.o,$(SRC)) $(OUT)/objects/tracker.o
.PHONY: all engine
all: $(OUT)/bass.wasm
engine: $(OBJ)
$(OUT)/objects/%.o: %.cpp $(ROOT)/web/wasm.mk
	@mkdir -p $(@D)
	@$(CXX) $(CXXOPT) -Dlv2_descriptor=helm_descriptor -c $< -o $@
$(OUT)/objects/tracker.o: jt/tracker.c $(ROOT)/web/wasm.mk
	@$(CC) $(OPT) -DHELM_BASS_WEB -std=gnu11 -Dlv2_descriptor=jt_descriptor -c $< -o $@
$(OUT)/objects/bridge.o: $(ROOT)/web/bridge.cpp $(ROOT)/web/wasm.mk
	@$(CXX) $(CXXOPT) -c $< -o $@
$(OUT)/bass.wasm: $(OBJ) $(OUT)/objects/bridge.o
	@$(CXX) -O3 -mexec-model=reactor -Wl,--strip-all,-z,stack-size=2097152,--initial-memory=33554432,--max-memory=134217728 $^ -o $@
-include $(OBJ:.o=.d) $(OUT)/objects/bridge.d
