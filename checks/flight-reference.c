// Private test frontend. Link only with the independent Snes9x checkout.
// stdin: a 512 KiB to 5 MiB image followed by one or two little-endian pad masks per frame.
// fd 3: optional KartTrace, sample count, cropped RGB565 picture and interleaved stereo PCM.
#include <libretro.h>
#if defined(GEAR) || defined(GX)
#include "league-trace.h"
LeagueTrace *observe_gear(void);
#endif
#ifdef RACE
#include "league-trace.h"
LeagueTrace *observe_st010(void);
#endif
#ifdef DUNGEON
#include "league-trace.h"
LeagueTrace *observe_dungeon(void);
#endif
#ifdef SPC
#include "league-trace.h"
#endif
#ifdef ALPHA
#include "alpha-trace.h"
#endif
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#ifdef X2
#include "x2-trace.h"
#endif

#ifdef KIRBY
#include "kirby-trace.h"
#endif
#ifdef KART
#include "kart-trace.h"
bool observe_dsp(void);
void collect_dsp(KartTrace *);
#endif

static unsigned pad[2], samples, pictures;
static uint16_t screen[224][256];
static int16_t pcm[4096];
static bool rgb565, clock_set, scope;
static uint32_t gun;
static unsigned toggle;

static void require(bool ok, const char *why) {
    if (!ok) {
        fprintf(stderr, "Reference failed: %s\n", why);
        exit(1);
    }
}

static bool environment(unsigned cmd, void *data) {
    if (cmd == RETRO_ENVIRONMENT_SET_PIXEL_FORMAT) {
        rgb565 = *(enum retro_pixel_format *)data == RETRO_PIXEL_FORMAT_RGB565;
        return rgb565;
    }
    if (cmd == RETRO_ENVIRONMENT_GET_VARIABLE) {
        struct retro_variable *var = data;
        if (scope && !strcmp(var->key, "snes9x_superscope_crosshair")) {
            var->value = "0";
            return true;
        }
        if (!strcmp(var->key, "snes9x_overclock_superfx")) {
            var->value = "100%";
            clock_set = true;
            return true;
        }
    }
    return false;
}

static void video(const void *src, unsigned w, unsigned h, size_t pitch) {
#ifdef GX
    if (!src || h != 224) return;
#endif
    require(src && (w == 256 || w == 512) && h == 224 && pitch >= 2 * w,
            "unexpected picture format");
    for (unsigned y = 0; y < h; ++y) {
        const uint16_t *row = (const uint16_t *)((const uint8_t *)src + y * pitch);
        for (unsigned x = 0; x < 256; ++x) screen[y][x] = row[x * (w / 256)];
    }
    ++pictures;
}

static size_t audio(const int16_t *src, size_t n) {
    require(n <= 2048 - samples, "audio overflow");
    if (n) memcpy(pcm + 2 * samples, src, 4 * n);
    samples += n;
    return n;
}

static void sample(int16_t l, int16_t r) {
    audio((int16_t[]){l, r}, 1);
}

static void poll(void) {}
static int16_t input(unsigned port, unsigned device, unsigned index, unsigned id) {
    if (scope && port == 1 && device == RETRO_DEVICE_LIGHTGUN) {
        int x=(gun>>8)&255, y=((gun>>16)&255)-8;
        switch (id) {
            case RETRO_DEVICE_ID_LIGHTGUN_SCREEN_X: return (2*x+1)*65535/512-32767;
            case RETRO_DEVICE_ID_LIGHTGUN_SCREEN_Y: return (2*y+1)*65535/448-32767;
            case RETRO_DEVICE_ID_LIGHTGUN_TRIGGER: return !!(gun&128);
            case RETRO_DEVICE_ID_LIGHTGUN_CURSOR: return !!(gun&64);
            case RETRO_DEVICE_ID_LIGHTGUN_TURBO: return !!toggle;
            case RETRO_DEVICE_ID_LIGHTGUN_START: return !!(gun&16);
            case RETRO_DEVICE_ID_LIGHTGUN_IS_OFFSCREEN: return !!(gun&2);
        }
    }
    return port < 2 && device == RETRO_DEVICE_JOYPAD && !index && id < 12 && (pad[port] & (1u << id));
}

int main(int argc, char **argv) {
    static uint8_t rom[5 << 20];
    bool ports = (argc == 3 || argc == 4) && (!strcmp(argv[2], "ntsc") || !strcmp(argv[2], "pal"));
    size_t size = argc >= 2 ? strtoul(argv[1], NULL, 10) : 1 << 20;
    require(size == (1 << 19) || size == (1 << 20) || size == 0x180000 ||
            size == (2 << 20) || size == (3 << 20) || size == (4 << 20) || size == sizeof rom, "ROM size");
    FILE *out = fdopen(3, "wb");
    require(out && fread(rom, 1, size, stdin) == size, "ROM input");
    scope = argc == 3 && !strcmp(argv[2], "scope");
    retro_set_environment(environment);
    retro_set_video_refresh(video);
    retro_set_audio_sample(sample);
    retro_set_audio_sample_batch(audio);
    retro_set_input_poll(poll);
    retro_set_input_state(input);
    retro_init();
    const struct retro_game_info game = { "local.sfc", rom, size, NULL };
    require(retro_load_game(&game), "load");
    retro_set_controller_port_device(0, RETRO_DEVICE_JOYPAD);
#ifdef SPC
    bool baseball = argc==3 && !strcmp(argv[2],"league");
    bool sharp = argc==3 && !strcmp(argv[2],"sharp");
    if (sharp) {
        uint8_t *clock = retro_get_memory_data(RETRO_MEMORY_RTC);
        require(clock && retro_get_memory_size(RETRO_MEMORY_RTC)>=20,"S-RTC");
        memset(clock,0,20);
        clock[6]=clock[8]=1;
        clock[11]=10;
        clock[12]=6;
        memset(retro_get_memory_data(RETRO_MEMORY_SYSTEM_RAM),0,131072);
    }
    if (baseball || sharp) {
        require(retro_get_memory_size(RETRO_MEMORY_SAVE_RAM)==8192, "battery");
        memset(retro_get_memory_data(RETRO_MEMORY_SAVE_RAM),0,8192);
    }
#endif
#ifdef DUNGEON
    LeagueTrace *dungeon = observe_dungeon();
    require(dungeon && retro_get_memory_size(RETRO_MEMORY_SAVE_RAM)==32768, "DSP-2 board");
    memset(retro_get_memory_data(RETRO_MEMORY_SAVE_RAM),0,32768);
    memset(retro_get_memory_data(RETRO_MEMORY_SYSTEM_RAM),0,131072);
#endif
#ifdef RACE
    LeagueTrace *race = observe_st010();
    uint8_t *shared = retro_get_memory_data(RETRO_MEMORY_SAVE_RAM);
    uint8_t *work = retro_get_memory_data(RETRO_MEMORY_SYSTEM_RAM);
    require(race && shared && work && retro_get_memory_size(RETRO_MEMORY_SAVE_RAM)>=4096,"ST010 board");
    memset(shared,0,4096);
    memset(work,0,131072);
#endif
    bool dual = argc == 3 && !strcmp(argv[2], "dual");
#if defined(GEAR) || defined(GX)
    LeagueTrace *gear = observe_gear();
    uint8_t *work = retro_get_memory_data(RETRO_MEMORY_SYSTEM_RAM);
    require(gear && work && retro_get_memory_size(RETRO_MEMORY_SYSTEM_RAM)>=131072,"DSP board");
#ifdef GX
    uint8_t *battery = retro_get_memory_data(RETRO_MEMORY_SAVE_RAM);
    require(battery && retro_get_memory_size(RETRO_MEMORY_SAVE_RAM)==8192, "DSP-3 SRAM");
    memset(battery,0,8192);
#endif
    memset(work,0,131072);
    dual = true;
#endif
    if (scope) {
        retro_set_controller_port_device(1, (1 << 8) | RETRO_DEVICE_LIGHTGUN);
        memset(retro_get_memory_data(RETRO_MEMORY_SYSTEM_RAM), 0, 131072);
        memset(retro_get_memory_data(RETRO_MEMORY_SAVE_RAM), 0, 8192);
    }
    if (dual) retro_set_controller_port_device(1, RETRO_DEVICE_JOYPAD);
#ifdef KART
    retro_set_controller_port_device(1, RETRO_DEVICE_JOYPAD);
    require(observe_dsp(), "expected DSP-1 HiROM callbacks");
    // Match the zeroed cold-start memory in LakeSnes. Snes9x normally
    // fills WRAM with $55, which changes the initial player selection.
    require(retro_get_memory_size(RETRO_MEMORY_SAVE_RAM) == 2048, "expected 2 KiB battery");
    memset(retro_get_memory_data(RETRO_MEMORY_SAVE_RAM), 0, 2048);
    require(retro_get_memory_size(RETRO_MEMORY_SYSTEM_RAM) == 131072, "expected 128 KiB WRAM");
    memset(retro_get_memory_data(RETRO_MEMORY_SYSTEM_RAM), 0, 131072);
#endif
    struct retro_system_av_info info;
    retro_get_system_av_info(&info);
    if (ports) {
        unsigned region = !strcmp(argv[2], "pal") ? RETRO_REGION_PAL : RETRO_REGION_NTSC;
        require(retro_get_region() == region, "generated cartridge region");
        // Generated cartridge only. Read its WRAM report after the VBlank split.
        require(retro_get_memory_size(RETRO_MEMORY_SYSTEM_RAM) == 131072, "WRAM size");
        for (int i = 0; i < 4; ++i) {
            samples = pictures = 0;
            retro_run();
        }
        uint8_t *ram = retro_get_memory_data(RETRO_MEMORY_SYSTEM_RAM);
        unsigned n = argc == 4 ? 2048 : 32;
        require(ram && fwrite(ram + 16, 1, n, out) == n && !fclose(out), "port report");
        retro_unload_game();
        retro_deinit();
        return 0;
    }
    unsigned expected = RETRO_REGION_NTSC;
#if defined(RACE) || defined(GEAR) || defined(GX)
    if (argc == 3 && !strcmp(argv[2], "race-pal")) expected = RETRO_REGION_PAL;
#endif
    require(rgb565 && clock_set && retro_get_region() == expected &&
            info.timing.sample_rate == 32040, "expected region, RGB565, 32040 Hz and stock clock");
    int lo;
    while ((lo = getchar()) != EOF) {
        int hi = getchar();
        require(hi != EOF, "pad input");
        pad[0] = lo | (hi << 8);
        if (scope) {
            uint32_t next;
            require(fread(&next, sizeof next, 1, stdin)==1, "Scope input");
            toggle=(gun ^ next)&32;
            gun=next;
        }
#ifdef KART
        dual = true;
#endif
        if (dual) {
            lo = getchar();
            hi = getchar();
            require(lo != EOF && hi != EOF, "second pad input");
            pad[1] = lo | (hi << 8);
        }
#ifdef SPC
        if (baseball && (pad[0]&0x8000)) retro_reset();
#endif
        samples = pictures = 0;
        retro_run();
#ifdef RACE
        race->reserved[5] = pictures;
        require(!race->overflow && fwrite(race,32+race->size,1,out)==1 &&
                fwrite(shared,4096,1,out)==1 && fwrite(work,131072,1,out)==1,"ST010 trace");
        race->size = 0;
#endif
        if (scope) {
            uint8_t *ram = retro_get_memory_data(RETRO_MEMORY_SYSTEM_RAM);
            require(fwrite(ram+16, 1, 560, out)==560, "Scope report");
        }
#if defined(GEAR) || defined(GX)
        gear->reserved[5] = pictures;
        require(!gear->overflow && fwrite(gear,32+gear->size,1,out)==1 &&
#ifdef GX
                fwrite(battery,8192,1,out)==1 &&
#endif
                fwrite(work,131072,1,out)==1,"DSP trace");
        gear->size = 0;
#elif !defined(RACE)
        require(pictures == 1, "expected one callback per frame");
#endif
#ifdef DUNGEON
        uint8_t *work = retro_get_memory_data(RETRO_MEMORY_SYSTEM_RAM);
        memcpy(dungeon->reserved, work, sizeof dungeon->reserved);
        require(!dungeon->overflow && fwrite(dungeon,32+dungeon->size,1,out)==1 &&
                fwrite(work+0x10000,1040,1,out)==1,"DSP-2 trace");
        dungeon->size = 0;
#endif
#ifdef SPC
        LeagueTrace *t = retro_get_memory_data(0x7110);
        if (sharp) {
            uint8_t *ram = retro_get_memory_data(RETRO_MEMORY_SYSTEM_RAM);
            require(t && !t->overflow && ram,"Sharp packet");
            memcpy(t->reserved,ram,sizeof t->reserved);
            require(fwrite(t,32+t->size,1,out)==1 && fwrite(ram+0x10000,1040,1,out)==1,"Sharp trace");
        } else if (baseball) {
            require(t && !t->overflow && fwrite(t,32+t->size,1,out)==1,"SPC stream");
        } else {
            uint8_t *ram = retro_get_memory_data(RETRO_MEMORY_SYSTEM_RAM);
            require(ram && fwrite(ram + 0x10000, 1, 1040, out) == 1040, "SPC report");
        }
        t->size=t->overflow=0;
#endif
#ifdef ALPHA
        AlphaTrace *trace = retro_get_memory_data(0x534444);
        require(trace && !trace->overflow && fwrite(trace, 32 + trace->size, 1, out) == 1, "S-DD1 trace");
        memset(trace, 0, 32);
#endif
#ifdef X2
        X2Trace *trace = retro_get_memory_data(0x435834);
        require(trace && fwrite(trace, sizeof *trace, 1, out) == 1, "CX4 trace");
        memset(trace, 0, sizeof *trace);
#endif
#ifdef KART
        KartTrace trace;
        collect_dsp(&trace);
        require(fwrite(&trace, sizeof trace, 1, out) == 1, "DSP trace");
#endif
#ifdef KIRBY
        KirbyTrace *trace = retro_get_memory_data(0x534131);
        require(trace && fwrite(trace, sizeof *trace, 1, out) == 1, "SA-1 trace");
        memset(trace, 0, sizeof *trace);
#endif
        require(fputc(samples & 255, out) != EOF && fputc(samples >> 8, out) != EOF &&
                fwrite(screen, sizeof screen, 1, out) == 1 &&
                fwrite(pcm, 4, samples, out) == samples, "frame output");
    }
    require(!ferror(stdin) && fclose(out) == 0, "stream");
    retro_unload_game();
    retro_deinit();
}
