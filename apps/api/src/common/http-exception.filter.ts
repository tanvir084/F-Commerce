import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Response } from 'express';
import { Error as MongooseError, mongo } from 'mongoose';

/**
 * Turns predictable failures into clean 4xx responses instead of 500s:
 * - a malformed id in a path param (Mongoose CastError) → 400
 * - a duplicate key → 409
 * - a schema validation failure → 400
 * Anything genuinely unexpected is logged server-side and returned as a
 * generic 500 so internals never leak to a client.
 */
@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger('Http');

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();

    // Streaming endpoints (SSE) may already have sent headers.
    if (res.headersSent) return;

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const body = exception.getResponse();
      res.status(status).json(
        typeof body === 'string'
          ? { statusCode: status, message: body }
          : body,
      );
      return;
    }

    if (exception instanceof MongooseError.CastError) {
      res.status(HttpStatus.BAD_REQUEST).json({
        statusCode: HttpStatus.BAD_REQUEST,
        error: 'Bad Request',
        message: `Invalid ${exception.path}`,
      });
      return;
    }

    if (exception instanceof MongooseError.ValidationError) {
      res.status(HttpStatus.BAD_REQUEST).json({
        statusCode: HttpStatus.BAD_REQUEST,
        error: 'Bad Request',
        message: Object.values(exception.errors).map((e) => e.message),
      });
      return;
    }

    if (
      exception instanceof mongo.MongoServerError &&
      exception.code === 11000
    ) {
      res.status(HttpStatus.CONFLICT).json({
        statusCode: HttpStatus.CONFLICT,
        error: 'Conflict',
        message: 'That record already exists',
      });
      return;
    }

    this.logger.error(
      exception instanceof Error ? exception.stack : String(exception),
    );
    res.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: 'Internal Server Error',
      message: 'Something went wrong — please try again',
    });
  }
}
