import { Test, TestingModule } from "@nestjs/testing";
import {
  ExecutionContext,
  INestApplication,
  ValidationPipe,
} from "@nestjs/common";
import { AppModule } from "../app.module";
import { JwtAuthGuard } from "../auth/jwt-auth/jwt-auth.guard";
import request from "supertest";
import { EventsService } from "./events.service";
import { PrismaService } from "../prisma/prisma.service";
import { createHash } from "crypto";
import { Server } from "http";

const mockEventsService = {
  findAll: jest.fn().mockResolvedValue([
    {
      id: "event-1",
      eventType: "payment.successful",
      payload: { amount: 5000 },
      accountId: "account-1",
      createdAt: new Date(),
    },
  ]),
  create: jest.fn().mockResolvedValue({
    id: "event-2",
    eventType: "payment.successful",
    payload: { amount: 5000 },
    accountId: "account-1",
    createdAt: new Date(),
  }),
};

const mockPrismaService = {
  apiKey: {
    findUnique: jest.fn(),
    update: jest.fn(),
  },
};
describe("Events (e2e)", () => {
  // interface UnauthorizedResponse {
  //   statusCode: number;
  //   message: string;
  //   error: string;
  // }

  interface MockRequest {
    user?: {
      userId: string;
      accountId: string;
      role: string;
    };
  }
  let app: INestApplication;

  beforeEach(async () => {
    jest.clearAllMocks();
    const keyHash = createHash("sha256")
      .update("Sample-valid-api-key")
      .digest("hex");
    mockPrismaService.apiKey.findUnique.mockResolvedValue({
      id: "api-key-1",
      keyHash,
      accountId: "account-1",
      revokedAt: null,
    });
    mockPrismaService.apiKey.update.mockResolvedValue({});
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate: (context: ExecutionContext) => {
          const request = context.switchToHttp().getRequest<MockRequest>();

          request.user = {
            userId: "user-1",
            accountId: "account-1",
            role: "OWNER",
          };

          return true;
        },
      })
      .overrideProvider(EventsService)
      .useValue(mockEventsService)
      .overrideProvider(PrismaService)
      .useValue(mockPrismaService)
      .compile();

    app = moduleFixture.createNestApplication();

    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        transform: true,
      }),
    );

    await app.init();
  });

  // it("/events (GET) should reject unauthenticated requests", async () => {
  //   const response = await request(app.getHttpServer())
  //     .get("/events")
  //     .expect(401);
  //
  //   const body = response.body as UnauthorizedResponse;
  //
  //   expect(body.statusCode).toBe(401);
  //   expect(body.message).toEqual(expect.any(String));
  //   expect(body.error).toBe("Unauthorized");
  // });

  it("/events (GET) should return events", async () => {
    const response = await request(app.getHttpServer() as Server)
      .get("/events")
      .expect(200);

    expect(response.body).toEqual([
      expect.objectContaining({
        id: "event-1",
        eventType: "payment.successful",
        accountId: "account-1",
      }),
    ]);
  });

  it("/events (GET) should filter events by eventType", async () => {
    const response = await request(app.getHttpServer() as Server)
      .get("/events")
      .query({ eventType: "payment.successful" })
      .expect(200);

    expect(mockEventsService.findAll).toHaveBeenCalledWith(
      "account-1",
      "payment.successful",
      1,
      10,
    );

    expect(response.body).toEqual([
      expect.objectContaining({
        eventType: "payment.successful",
      }),
    ]);
  });

  it("/events (GET) should support pagination", async () => {
    await request(app.getHttpServer() as Server)
      .get("/events")
      .query({
        page: 2,
        limit: 5,
      })
      .expect(200);

    expect(mockEventsService.findAll).toHaveBeenCalledWith(
      "account-1",
      undefined,
      2,
      5,
    );
  });

  it("/events (GET) should reject invalid pagination", async () => {
    await request(app.getHttpServer() as Server)
      .get("/events")
      .query({
        page: 0,
        limit: 10,
      })
      .expect(400);

    expect(mockEventsService.findAll).not.toHaveBeenCalled();
  });

  //TEST POST REQUEST
  it("/events (POST) should reject requests without an API key", async () => {
    await request(app.getHttpServer() as Server)
      .post("/events")
      .send({
        eventType: "payment.successful",
        payload: { amount: 5000 },
      })
      .expect(401);
  });

  it("/events (POST) should reject an invalid API key", async () => {
    await request(app.getHttpServer() as Server)
      .post("/events")
      .set("x-api-key", "sampleinvalid-api-key")
      .send({
        eventType: "payment.successful",
        payload: { amount: 5000 },
      })
      .expect(401);
  });

  it("/events (POST) should accept a valid API key", async () => {
    const response = await request(app.getHttpServer() as Server)
      .post("/events")
      .set("x-api-key", "Sample-valid-api-key")
      .send({
        eventType: "payment.successful",
        payload: { amount: 5000 },
      });
    expect(mockPrismaService.apiKey.findUnique).toHaveBeenCalled();
    expect(response.status).not.toBe(401);
  });

  it("/events (POST) should create an event with a valid API key", async () => {
    const response = await request(app.getHttpServer() as Server)
      .post("/events")
      .set("x-api-key", "Sample-valid-api-key")
      .send({
        eventType: "payment.successful",
        payload: { amount: 5000 },
      })
      .expect(201);

    expect(mockEventsService.create).toHaveBeenCalledTimes(1);

    expect(mockEventsService.create).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: "payment.successful",
        payload: { amount: 5000 },
      }),
      "account-1",
    );

    //CHECK HTTP RESPONSE
    expect(response.status).toBe(201);

    expect(response.body).toEqual(
      expect.objectContaining({
        id: "event-2",
        eventType: "payment.successful",
        accountId: "account-1",
      }),
    );

    expect(mockEventsService.create).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: "payment.successful",
        payload: { amount: 5000 },
      }),
      "account-1",
    );

    expect(response.body).toEqual(
      expect.objectContaining({
        id: "event-2",
        eventType: "payment.successful",
        accountId: "account-1",
      }),
    );
  });

  it("/events (POST) should reject invalid event data", async () => {
    await request(app.getHttpServer() as Server)
      .post("/events")
      .set("x-api-key", "Sample-valid-api-key")
      .send({
        eventType: "",
        payload: { amount: 5000 },
      })
      .expect(400);

    expect(mockEventsService.create).not.toHaveBeenCalled();
  });

  it("/events (POST) should reject a non-object payload", async () => {
    await request(app.getHttpServer() as Server)
      .post("/events")
      .set("x-api-key", "Sample-valid-api-key")
      .send({
        eventType: "payment.successful",
        payload: "invalid-payload",
      })
      .expect(400);

    expect(mockEventsService.create).not.toHaveBeenCalled();
  });

  afterEach(async () => {
    await app.close();
  });
});
