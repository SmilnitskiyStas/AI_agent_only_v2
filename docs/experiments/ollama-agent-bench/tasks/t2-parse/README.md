# parseDuration(input) -> seconds (integer)

Accepts a string made of one or more `<integer><unit>` parts, units `d`, `h`, `m`, `s`
(1d = 86400 s, 1h = 3600 s, 1m = 60 s, 1s = 1 s). Parts may be separated by spaces and
may appear in any order; the same unit must not appear twice.

Examples: "1h30m" -> 5400, "45s" -> 45, "2d" -> 172800, "1h 15m 10s" -> 4510.

Throws TypeError for: non-string input, empty or blank string, decimals ("1.5h"), unknown
units ("5x"), a number without a unit ("90"), negative numbers, a repeated unit ("1h 2h").
