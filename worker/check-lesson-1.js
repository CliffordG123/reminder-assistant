// Checks your Lesson 1 answers. You do not need to change this file.
import worker, { isDue } from "./src/index.js";

let passed = 0;
let total = 0;

function check(label, ok) {
  total++;
  if (ok) passed++;
  console.log(`${ok ? "PASS" : "NOT YET"}  ${label}`);
}

const response = await worker.fetch(new Request("http://localhost/hello"));
const { message } = await response.json();

check("Gap 1: the assistant has a name", !/^Hi, I am\s*!$/.test(message));
check("Gap 2: a reminder from the past is due", isDue(100, 200) === true);
check("Gap 2: a reminder for right now is due", isDue(200, 200) === true);
check("Gap 2: a reminder for the future is NOT due", isDue(300, 200) === false);

console.log(`\n${passed} of ${total} passed.`);
if (passed === total) console.log(message);
