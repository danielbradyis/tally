suppressMessages(library(np)); library(jsonlite)
d <- fromJSON("test/refs-blocklength.json", simplifyVector=FALSE)
for (i in seq_along(d$cases)) { x <- unlist(d$cases[[i]]$x); b <- b.star(x); d$cases[[i]]$npStationary <- b[1,1]; d$cases[[i]]$npCircular <- b[1,2] }
d$made_by <- paste0(d$made_by, "; R ", R.version$major, ".", R.version$minor, " np ", packageVersion("np"), " b.star (round = FALSE), test/blocklength.R")
write_json(d, "test/refs-blocklength.json", digits=NA, auto_unbox=TRUE)
