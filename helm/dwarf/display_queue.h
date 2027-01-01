// SPDX-License-Identifier: GPL-2.0-or-later
#pragma once
#include <errno.h>
#include <pthread.h>
#include <semaphore.h>
#include <stdbool.h>

// One audio producer and one normal-priority consumer. Include after defining
// DisplayJob, DisplayResult, DisplayState, DISPLAY_SLOTS and display_compute.
// Both languages use the same lock-free word operations on the MOD toolchain.
#if __GCC_ATOMIC_INT_LOCK_FREE != 2
#error The display queue requires lock-free 32-bit atomics
#endif
static inline unsigned dq_read(const unsigned *p) {
    return __atomic_load_n(p,__ATOMIC_ACQUIRE);
}
static inline void dq_write(unsigned *p,unsigned n) {
    __atomic_store_n(p,n,__ATOMIC_RELEASE);
}
enum { DISPLAY_RESULTS=4 };
typedef struct {
    unsigned epoch;
    DisplayJob value;
} DisplaySlot;
typedef struct {
    unsigned epoch;
    DisplayResult value;
} DisplayReply;
typedef struct {
    // Writers use private counters and publish only completed slots.
    unsigned sent,received,epoch,stop;
    unsigned write_index,read_index;
    char padding[64];
    unsigned consumed,published;
    DisplaySlot input[DISPLAY_SLOTS];
    DisplayReply output[DISPLAY_RESULTS];
    DisplayState state;
    pthread_t thread;
    sem_t wake;
} DisplayQueue;

static void *display_worker(void *arg) {
    DisplayQueue *q=(DisplayQueue *)arg;
    unsigned head=0,tail=0,epoch=0;
    for(;;) {
        int status;
        do { status=sem_wait(&q->wake); } while(status&&errno==EINTR);
        if(status||dq_read(&q->stop))return NULL;
        while(head!=dq_read(&q->sent)) {
            if(dq_read(&q->stop))return NULL;
            const DisplaySlot *in=&q->input[head%DISPLAY_SLOTS];
            if(in->epoch==dq_read(&q->epoch)) {
                DisplayResult result;
                if(display_compute(&q->state,&in->value,&result,epoch!=in->epoch)
                   &&tail-dq_read(&q->received)<DISPLAY_RESULTS) {
                    DisplayReply *out=&q->output[tail%DISPLAY_RESULTS];
                    out->epoch=in->epoch;
                    out->value=result;
                    dq_write(&q->published,++tail);
                }
                epoch=in->epoch;
            }
            dq_write(&q->consumed,++head);
        }
    }
}
// Only instantiate/cleanup may start, stop or wait for the worker. Never
// inherit an audio thread's realtime policy. The owner zero-initializes q.
static bool display_start(DisplayQueue *q) {
    pthread_attr_t attr;
    if(sem_init(&q->wake,0,0))return false;
    bool ok=false;
    q->epoch=1;
    if(!pthread_attr_init(&attr)) {
        ok=!pthread_attr_setinheritsched(&attr,PTHREAD_EXPLICIT_SCHED)
            &&!pthread_attr_setschedpolicy(&attr,SCHED_OTHER)
            &&!pthread_create(&q->thread,&attr,display_worker,q);
        pthread_attr_destroy(&attr);
    }
    if(!ok)sem_destroy(&q->wake);
    return ok;
}
static void display_stop(DisplayQueue *q) {
    dq_write(&q->stop,1);
    sem_post(&q->wake);
    pthread_join(q->thread,NULL);
    sem_destroy(&q->wake);
}
static inline void display_cancel(DisplayQueue *q) {
    dq_write(&q->epoch,dq_read(&q->epoch)+1);
    q->read_index=dq_read(&q->published);
    dq_write(&q->received,q->read_index);
}
static inline DisplayJob *display_reserve(DisplayQueue *q) {
    if(q->write_index-dq_read(&q->consumed)>=DISPLAY_SLOTS)return NULL;
    DisplaySlot *in=&q->input[q->write_index%DISPLAY_SLOTS];
    in->epoch=dq_read(&q->epoch);
    return &in->value;
}
static inline void display_commit(DisplayQueue *q,bool wake) {
    dq_write(&q->sent,++q->write_index);
    if(wake)sem_post(&q->wake);
}
static inline bool display_latest(DisplayQueue *q,DisplayResult *result) {
    unsigned end=dq_read(&q->published);
    if(end==q->read_index)return false;
    const DisplayReply *out=&q->output[(end-1)%DISPLAY_RESULTS];
    bool fresh=out->epoch==dq_read(&q->epoch);
    if(fresh)*result=out->value;
    q->read_index=end;
    dq_write(&q->received,end);
    return fresh;
}
