import app from "./app";
import config from "./app/config/env";
import { prisma } from "./app/lib/prisma";

const PORT = config.port || 5000;

async function main() {
  try {
    await prisma.$connect();

    console.log("Connencted to the database");

    app.listen(PORT, () => {
      console.log("Server is running on port " + PORT);
    });
  } catch (error) {
    console.log(error);
    await prisma.$disconnect();
    process.exit(1);
  }
}

main();
