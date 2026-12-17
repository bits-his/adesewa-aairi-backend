const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env.render'), override: true });
process.env.NODE_ENV = 'development';
process.env.PORT = process.env.PORT || '8080';
