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
