// What effect 4.2.3 does otherwise than the port beside it.
//
// With nothing for what the filter turns down, the effect fails with what the filter gives
// back of each failure, and one it would have taken after the first is dropped: 4.2.2
// failed with the cause as it was.
export const catchFilter = dual(first, (self, filter, f, orElse) =>
  catchCauseUnary(self, (cause) => {
    const found = Cause.findError(cause);
    if (Result.isFailure(found)) return failCause(cause);
    const kept = filter(found.success);
    if (Result.isSuccess(kept)) return f(kept.success);
    if (orElse) return orElse(kept.failure);
    const rest = cause.reasons.slice(1).map((reason) => filter(reason.error));
    return failCause(
      Cause.fromReasons(
        [kept, ...rest].filter(Result.isFailure).map((r) => Cause.makeFailReason(r.failure)),
      ),
    );
  }),
);
// Each failure of the cause is unwrapped: 4.2.2 kept the first and no other.
export const unwrapReason = dual(2, (self, errorTag) =>
  mapError(self, (e) =>
    Predicate.isTagged(e, errorTag) && Predicate.hasProperty(e, "reason") ? e.reason : e,
  ),
);
