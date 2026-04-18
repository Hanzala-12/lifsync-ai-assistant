const fs = require('fs');
const path = require('path');

function checkForConsoleLog(dir) {
  const files = fs.readdirSync(dir);
  for (const file of files) {
    const filePath = path.join(dir, file);
    const stat = fs.statSync(filePath);
    if (stat.isDirectory() && !file.startsWith('.') && file !== 'node_modules') {
      checkForConsoleLog(filePath);
    } else if (file.endsWith('.ts') || file.endsWith('.tsx') || file.endsWith('.js') || file.endsWith('.jsx')) {
      const content = fs.readFileSync(filePath, 'utf8');
      if (content.includes('console.log')) {
        console.error(`console.log found in ${filePath}`);
        process.exit(1);
      }
    }
  }
}

checkForConsoleLog(path.join(__dirname, '..', 'src'));
console.log('No console.log found in source files.');