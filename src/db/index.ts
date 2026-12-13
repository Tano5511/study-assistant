import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema';

// Singleton pattern para conexión
let dbInstance: ReturnType<typeof drizzle<typeof schema>> | null = null;
let sqlInstance: postgres.Sql | null = null;

export function getDb() {
  if (!dbInstance) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error('DATABASE_URL no está configurado en .env');
    }

    sqlInstance = postgres(connectionString, {
      max: 10,
      idle_timeout: 20,
      connect_timeout: 10,
      prepare: false,
      onnotice: () => {}, // Silenciar notices de pgvector
    });

    dbInstance = drizzle(sqlInstance, { schema });
  }
  return dbInstance;
}

export function getSql() {
  if (!sqlInstance) {
    getDb(); // Inicializa ambos
  }
  return sqlInstance!;
}

export async function closeDb() {
  if (sqlInstance) {
    await sqlInstance.end();
    sqlInstance = null;
    dbInstance = null;
  }
}

export { schema };
export type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';