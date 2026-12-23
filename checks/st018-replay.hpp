// Feed host operations between individual reference bus cycles. At an
// equal timestamp the chip access is visible to the host first.
struct Event { uint64_t time; uint32_t address, value; };
static std::vector<Event> events;
static unsigned cursor;
struct EndFrame {};
static void synchronize() {
    while (cursor<events.size() && events[cursor].time<=ref.clocks) {
        auto [time,address,v]=events[cursor];
        if (!address) throw EndFrame{};
        unsigned before=ref.bridge.status();
        unsigned data=v&511;
        if (v&256) ref.write(address,v);
        else data=ref.read(address,0);
        unsigned actual=data | (before<<16) | ((unsigned)ref.bridge.status()<<24);
        if (actual!=v) {
            fprintf(stderr,"Transfer %u at %06x got %08x, reference %08x\n",
                    cursor,address,v,actual);
            abort();
        }
        cursor++;
    }
}

static void readBytes(void *p,size_t n) {
    if (fread(p,1,n,stdin)!=n) abort();
}

static int replay() {
    int pal;
    while ((pal=getchar())!=EOF) {
        ref.reset();
        ref.clocks=0;
        ref.clockHook=nullptr;
        for (auto &v:ref.programRAM) v=0;
        for (auto &v:ref.programROM) v=getchar();
        for (auto &v:ref.dataROM) v=getchar();
        uint32_t count;
        readBytes(&count,4);
        assert(count<=65536);
        events.resize(count+1);
        readBytes(events.data(),sizeof(Event)*events.size());
        for (auto &e:events)
            e.time=e.time*21440000*(pal?1:11)/(pal?21281370:236250000);
        cursor=0;
        assert(events.back().address==0 && events.back().time<1000000);
        try {
            // Generated replay starts at power on without a reset pulse.
            ref.clocks=65535;
            synchronize();
            ref.bridge.ready=true;
            ref.clocks++;
            ref.clockHook=synchronize;
            while (true) ref.instruction();
        } catch (EndFrame&) {
            assert(cursor==count && ref.clocks==events.back().time);
            for (unsigned i=0;i<ST018_RAM;i++) assert(getchar()==ref.programRAM[i]);
            printf("%s %u port transfers, status transitions and final RAM matched at %u clocks\n",
                   pal?"PAL":"NTSC",cursor,ref.clocks);
        }
    }
    return 0;
}
