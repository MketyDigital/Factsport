# Ignore generated recurrence metadata only when equal to authored schedule.
.triggers |= with_entries(
  .value |= if has("evaluatedRecurrence") then
    if .type == "Recurrence" and .evaluatedRecurrence == .recurrence then
      del(.evaluatedRecurrence)
    else error("Evaluated recurrence differs from declared recurrence")
    end
  else . end
)
