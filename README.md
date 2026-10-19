Todo:
- find a place to store building layouts linked tk events
- find a way to have curved walls (svg path type definitions?)
- what does people location data look like (based on how we collect it)
- how do we then want to render people in the map
- add time controls below map and a way to choose which floor you're viewing at the top

Thoughts:
- the easy way to solve a couple of these is to not care about database size but not sure how its gonna hold up when we log where 100 people are evry 10 seconds for 10 hours = 360,000 database entries that then need storing then fetching and are able to be replayed in the course of 3 minutes!
- actual solution: dont store that much data! we can store 30000 records fine and replay over a minute

Nevermind its actually npm run dev and then localhost 4200