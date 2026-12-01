require('dotenv').config({ quiet: true });
const { PrismaClient } = require('@prisma/client');
 
// Runtime queries use DATABASE_URL (the pooled connection) via schema.prisma.
module.exports = new PrismaClient();
 