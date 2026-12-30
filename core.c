// mGBA in a web page: one game from memory, run frame by frame. player.js calls these.
#include <mgba/core/core.h>
#include <mgba/core/config.h>
#include <mgba/core/log.h>
#include <mgba-util/audio-buffer.h>
#include <mgba-util/audio-resampler.h>
#include <mgba-util/vfs.h>
#include <mgba/gba/core.h>
#include <emscripten.h>
#define API EMSCRIPTEN_KEEPALIVE

static struct mCore *core;
static struct mAudioBuffer out;
static struct mAudioResampler res;
static double rate;
static mColor pixels[240 * 160];
static int16_t sound[8192 * 2];

static void quiet(struct mLogger *l, int c, enum mLogLevel v, const char *f, va_list a) { (void) l; (void) c; (void) v; (void) f; (void) a; }
static struct mLogger logger = { .log = quiet };

API int start(void *rom, int size, double sample_rate) {
	mLogSetDefaultLogger(&logger);
	core = GBACoreCreate();
	if (!core || !core->init(core)) return 0;
	mCoreInitConfig(core, NULL);
	core->opts.volume = 0x100; core->opts.useBios = false; core->opts.skipBios = true;
	core->loadConfig(core, &core->config);
	core->setVideoBuffer(core, pixels, 240);
	core->setAudioBufferSize(core, 2048);
	if (!core->loadROM(core, VFileFromMemory(rom, size))) return 0;
	core->reset(core);
	rate = sample_rate;
	mAudioBufferInit(&out, 8192, 2);
	mAudioResamplerInit(&res, mINTERPOLATOR_SINC);
	mAudioResamplerSetDestination(&res, &out, rate);
	return 1;
}
// runs one frame; returns how many samples (left and right count as one) wait in sound_at()
API int frame(int keys) {
	core->setKeys(core, keys);
	core->runFrame(core);
	mAudioResamplerSetSource(&res, core->getAudioBuffer(core), core->audioSampleRate(core), true);
	mAudioResamplerProcess(&res);
	int n = (int) mAudioBufferRead(&out, sound, 8192);
	for (int i = 0; i < 240 * 160; i++) pixels[i] |= 0xFF000000u;
	return n;
}
API void *pixels_at(void) { return pixels; }
API void *sound_at(void) { return sound; }
API unsigned peek(unsigned at) { return core->rawRead32(core, at, -1); }
