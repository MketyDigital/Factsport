# Accept the two Azure management response shapes, never interpret an error as an empty inventory.
if type == "array" then
  {items:.,hasNextPage:false}
elif type == "object" and (.value|type)=="array" then
  {items:.value,hasNextPage:(.nextLink!=null)}
else error("Unrecognized Standard workflow inventory shape")
end
| {workflows:[.items[] | if type != "object" then error("Invalid workflow item") else {name,kind:(.kind // .properties.kind),state:(.properties.state // .state)} end],hasNextPage}
