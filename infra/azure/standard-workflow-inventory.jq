# Documented ARM Web Apps List Workflows returns an envelope with flowState.
# The hostruntime endpoint can return different fields. Never coerce null into a valid state.
if type == "array" then
  {items:.,hasNextPage:false}
elif type == "object" and (.value|type)=="array" then
  {items:.value,hasNextPage:(.nextLink!=null)}
else error("Unrecognized Standard workflow inventory shape")
end
| {workflows:[.items[] | if type != "object" then error("Invalid workflow item") else
  {name:(.name // .properties.name // .workflowName // .properties.workflowName),
   kind:(.kind // .properties.kind),
   state:(.properties.flowState // .flowState // .properties.state // .state)}
  | if (.name|type)=="string" and (.kind|type)=="string" and (.state|type)=="string" then . else error("Missing workflow name, kind or state") end
  end],hasNextPage}
