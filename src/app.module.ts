import { Module } from '@nestjs/common';
import { DrizzleModule } from '@nestjs/drizzle';
import { AuthModule } from './auth/index.js';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { EnvironmentVariablesSchema } from './config/index.js';
import { drizzle } from 'drizzle-orm/node-postgres';
import { HealthModule } from './health/index.js';
import { AuthenticationModule } from '@nestjs/authentication';
import { APP_FILTER, APP_PIPE } from '@nestjs/core';
import { AllExceptionsFilter, SchemaValidationPipe } from './shared/index.js';
import { EventsModule } from './events/index.js';
import { AuthorizationModule } from '@nestjs/authorization';
import { OrdersModule } from './orders/index.js';
import { ScheduleModule } from '@nestjs/schedule';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: (config) => EnvironmentVariablesSchema.parse(config),
    }),
    DrizzleModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        drizzle,
        connection: config.getOrThrow('DATABASE_URL'),
      }),
    }),
    AuthenticationModule.forRoot({
      session: {
        absoluteTtl: '14d',
        idleTtl: '3d',
      },
    }),
    ScheduleModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const enabled = config.getOrThrow('NODE_ENV') !== 'test';

        return {
          cronJobs: enabled,
          intervals: enabled,
          timeouts: enabled,
        };
      },
    }),
    AuthorizationModule.forRoot(),
    AuthModule,
    EventsModule,
    HealthModule,
    OrdersModule,
  ],
  providers: [
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
    { provide: APP_PIPE, useClass: SchemaValidationPipe },
  ],
})
export class AppModule {}
