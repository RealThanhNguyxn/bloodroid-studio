// Both standalone Blood programs are synchronous, with no installed effect
// handlers or continuations. An attempted suspension is an invalid dispatch.
int blood_is_active_dispatch(long long prompt) { return 0; }
void *blood_yield_to_handler(void *prompt,void *handler,void *state,void *args,long long count,int aborting) { __builtin_trap(); }
