-- The Daily run on its Post step (the owner's screenshot): the panel follows the row the big button posts next.
dofile_setup()
NS.startRoutine(); NS.runTimers(); serve()
for _ = 1, 3 do
  if NS.routineKind() == "post" then break end
  NS.routineKey(); NS.runTimers(); serve()
end
NS.selectView("today")
NS.redraw()
