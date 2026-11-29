#!/usr/bin/env node
// IOC 提取

const { extractIocsFromFile } = require('./lib/ioc');

const USAGE = 'Usage: extract_iocs.js <js-file>';
const { help, usage } = require('./lib/usage');
help(USAGE);

if (process.argv.length < 3) {
  usage(USAGE, 1)
}

console.log(JSON.stringify(extractIocsFromFile(process.argv[2]), null, 2));
