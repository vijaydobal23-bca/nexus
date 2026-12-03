interface Config {
  readonly AUTH_MONGO_URI: string;
  readonly AUTH_JWT_SECRET: string;
}

const config: Config = {
  AUTH_MONGO_URI: process.env.AUTH_MONGO_URI!,
  AUTH_JWT_SECRET: process.env.AUTH_JWT_SECRET!,
};

export default config; 
