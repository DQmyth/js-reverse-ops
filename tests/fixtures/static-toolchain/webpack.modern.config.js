// srcmodern/ (current syntax left as it is): built with target es2022 so that webpack and terser
// keep the optional chaining, the class fields, the BigInt and the rest for the cleaner to read.
// Usage: webpack -c webpack.modern.config.js --mode <production|development> --output-path <dir>
// (`web` + `es2022`: the environment of the page, and the syntax webpack and terser may keep)
module.exports = { context: __dirname, entry: './srcmodern/entry.js', devtool: false, target: ['web', 'es2022'], output: { filename: '[name].js' } };
