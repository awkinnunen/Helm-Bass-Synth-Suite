# SPDX-License-Identifier: GPL-3.0-or-later
BUILD ?= build/native
BUNDLE = $(BUILD)/HelmBassLive.lv2
ENGINE = $(wildcard ../mopo/src/*.cpp ../src/synthesis/*.cpp) ../src/common/helm_common.cpp
OBJECTS = $(patsubst ../%.cpp,$(BUILD)/%.o,$(ENGINE))
CXXFLAGS ?= -O3
FLAGS = $(CPPFLAGS) $(CXXFLAGS) -std=c++14 -fno-fast-math -fPIC -fvisibility=hidden -fwrapv -DNDEBUG -DHELM_POOL_SIZE=21 -include cstdint -include limits -I../mopo/src -I../src/common -I../src/synthesis
.PHONY: all engine test clean
all: $(BUNDLE)/helm_bass.so $(BUNDLE)/manifest.ttl
engine: $(OBJECTS)
$(BUILD)/%.o: ../%.cpp Makefile
	@mkdir -p $(@D)
	$(CXX) $(FLAGS) -MMD -MP -c $< -o $@
$(BUILD)/plugin.o: plugin.cpp ports.hpp programs.hpp program_change.hpp control-input-port-change-request.h Makefile
	@mkdir -p $(@D)
	$(CXX) $(FLAGS) $(LV2FLAGS) -MMD -MP -c $< -o $@
$(BUNDLE)/helm_bass.so: $(OBJECTS) $(BUILD)/plugin.o
	@mkdir -p $(@D)
	$(CXX) $(LDFLAGS) -shared -Wl,--no-undefined -o $@ $^ -lm -pthread
$(BUNDLE)/manifest.ttl: $(wildcard metadata/*.ttl)
	mkdir -p $(@D)
	cp metadata/*.ttl $(@D)/
$(BUILD)/test: test.cpp ports.hpp Makefile
	@mkdir -p $(@D)
	$(CXX) $(FLAGS) $(LV2FLAGS) test.cpp -o $@ -ldl
test: all $(BUILD)/test
	$(RUNNER) $(BUILD)/test $(BUNDLE)/helm_bass.so
clean:
	rm -rf build
-include $(OBJECTS:.o=.d) $(BUILD)/plugin.d

.PHONY: install
INSTALL_DIR ?= $(HOME)/.lv2
install: all
	mkdir -p $(INSTALL_DIR)/HelmBassLive.lv2
	cp $(BUNDLE)/*.ttl $(BUNDLE)/*.so $(INSTALL_DIR)/HelmBassLive.lv2/
