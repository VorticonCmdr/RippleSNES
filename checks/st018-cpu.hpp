static Arm6 arm;
static unsigned comparisons;
static void resetCPU() {
    ref.power();
    arm6_reset(&arm);
}

static void run(uint32_t op) {
    for (unsigned i=0;i<4;i++) ref.programROM[i]=bus.program[i]=op>>(8*i);
    ref.r(15)=0;
    arm.r[15]=arm.fill=0;
    ref.clocks=0;
    seen.clear(); expectedBus.clear();
    ref.instruction();
    unsigned cycles=1;
    while (!arm6_tick(&arm,&bus)) assert(++cycles<32);
    auto match=[&](unsigned reg,unsigned x,unsigned y) {
        if (x==y) return;
        fprintf(stderr,"Step %u op %08x field %u: %08x != %08x\n",comparisons,op,reg,x,y);
        abort();
    };
    for(unsigned i=0;i<16;i++) match(i,arm.r[i],ref.r(i));
    match(16,arm.cpsr,ref.cpsr());
    match(17,cycles,ref.clocks);
    match(18,arm.fetch,ref.pipeline.fetch.instruction);
    match(19,arm.decode,ref.pipeline.decode.instruction);
    match(20,arm.fill==0,ref.pipeline.reload);
    assert(seen==expectedBus);
    ++comparisons;
}

static void control() {
    resetCPU();
    for(unsigned f=0;f<16;f++) for(unsigned cond=0;cond<16;cond++) {
        arm.cpsr=(f<<28)|0xd3;
        ref.cpsr()=arm.cpsr;
        run((cond<<28)|0x0bfffffc);
    }
    run(0xeb000003);
    assert(arm.r[14]==4 && arm.r[15]==20);
    for(unsigned m:{17,18,19,23,27,19}) {
        run(0xe321f000|m);
        run(0xe10f1000);
        run(0xe14f2000);
        run(0xeb000002);
    }
    run(0xe321f010);
    run(0xef000001);
    assert((arm.cpsr&31)==19 && arm.r[15]==8);
    run(0xe1b0f00e);
    assert((arm.cpsr&31)==16 && arm.r[15]==4);
    run(0xe6000010);
    run(0xe1b0f00e);
    resetCPU();
    assert(!arm6_tick(&arm,&bus));
    resetCPU();
    assert(!arm.fill && !arm.r[15]);
    printf("%u control comparisons passed\n",comparisons);
}

static void arithmetic() {
    resetCPU();
    auto reg=[](unsigned r,unsigned v) { ref.r(r)=v; arm.r[r]=v; };
    for(unsigned i=0;i<8192;i++) {
        unsigned code=i&15;
        reg(0,random32()); reg(1,random32());
        reg(2,(unsigned[]){0,1,31,32,33,63,64,255}[(i>>6)&7]);
        unsigned op=0xe0100000 | code<<21 | ((code>=8 && code<=11)?0:0x3000);
        if (i&512) op|=0x2000000|(random32()&4095);
        else op|=1|((i>>4)&3)<<5|((i&1024)?0x210:((random32()&31)<<7));
        run(op);
    }
    for(unsigned i=0;i<512;i++) {
        reg(0,random32()); reg(1,random32()>>(i%32)); reg(2,random32());
        run(0xe0130190|((i&1)?0x202000:0));
    }
    reg(0,0x7fffffff); run(0xe2901001);
    assert(arm.r[1]==0x80000000 && (arm.cpsr>>28)==9);
    reg(0,0xffffffff); run(0xe2901001);
    assert(!arm.r[1] && (arm.cpsr>>28)==6);
    for(unsigned i=0;i<1024;i++) {
        reg(4,0xe0000100+(i&3)); reg(1,random32()); reg(2,12);
        unsigned flags=(i&31)<<20;
        run(0xe4041004 | flags);
        run(0xe6041002 | flags);
        run(0xe1043091 | (i&1)<<22);
        reg(4,0xe0000200);
        run(0xe804000f | (flags&~0x400000));
        for(unsigned j=0;j<ST018_RAM;j++) assert(bus.ram[j]==ref.programRAM[j]);
    }
    reg(4,0xe0000000); reg(0,0x80);
    run(0xe5840000); run(0xe594f000);
    assert(arm.r[15]==128);
    run(0xe8a40032); // writeback with base in list
    run(0xe8b40032);
    printf("%u total instruction comparisons passed\n",comparisons);
}
