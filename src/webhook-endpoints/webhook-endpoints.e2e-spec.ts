import { Test, TestingModule } from "@nestjs/testing";
import { INestApplication, ValidationPipe } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { Server } from "http";
import request from "supertest";
import { PrismaService } from "../prisma/prisma.service";
import { AppModule } from "../app.module";
import { AccountRole } from "../../generated/prisma/enums";

describe("WebhookEndpoints E2E", () => {
  let prisma: PrismaService;
  let module: TestingModule;
  let app: INestApplication;
  let jwtService: JwtService;
  let server: Server;

  beforeEach(async () => {
    module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    prisma = module.get<PrismaService>(PrismaService);
    jwtService = module.get<JwtService>(JwtService);

    await prisma.webhookEndpoint.deleteMany({
      where: {
        accountId: {
          in: ["account-1", "account-2"],
        },
      },
    });

    await prisma.account.deleteMany({
      where: {
        id: {
          in: ["account-1", "account-2"],
        },
      },
    });

    //create first account verify that one company cannot
    // retrieve another company's webhook endpoints.
    await prisma.account.create({
      data: {
        id: "account-1",
        name: "Test Company",
        slug: "test-company",
      },
    });

    //create second account verify that one company cannot
    // retrieve another company's webhook endpoints.
    await prisma.account.create({
      data: {
        id: "account-2",
        name: "Another Company",
        slug: "another-company",
      },
    });
    app = module.createNestApplication();

    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        transform: true,
      }),
    );

    await app.init();

    server = app.getHttpServer() as Server;
  });

  it("should allow OWNER to create a webhook endpoint", async () => {
    const token = jwtService.sign({
      sub: "user-1",
      accountId: "account-1",
      role: AccountRole.OWNER,
    });

    await request(server)
      .post("/webhook-endpoints")
      .set("Authorization", `Bearer ${token}`)
      .send({
        name: "Payment Webhook",
        url: "https://test.com/webhook",
      })
      .expect(201);
  });

  it("should allow ADMIN to create a webhook endpoint", async () => {
    const token = jwtService.sign({
      sub: "user-2",
      accountId: "account-1",
      role: AccountRole.ADMIN,
    });

    await request(server)
      .post("/webhook-endpoints")
      .set("Authorization", `Bearer ${token}`)
      .send({
        name: "Admin Webhook",
        url: "https://test.com/admin-webhook",
      })
      .expect(201);
  });

  it("should forbid MEMBER from creating a webhook endpoint", async () => {
    const token = jwtService.sign({
      sub: "user-3",
      accountId: "account-1",
      role: AccountRole.MEMBER,
    });

    await request(server)
      .post("/webhook-endpoints")
      .set("Authorization", `Bearer ${token}`)
      .send({
        name: "Member Webhook",
        url: "https://test.com/owner-webhook",
      })
      .expect(403);
  });

  it("should reject requests without a JWT", async () => {
    await request(server)
      .post("/webhook-endpoints")
      .send({
        name: "Unauthorized Webhook",
        url: "https://example.com/webhook",
      })
      .expect(401);
  });

  it("should allow OWNER to retrieve webhook endpoints", async () => {
    const token = jwtService.sign({
      sub: "user-1",
      accountId: "account-1",
      role: AccountRole.OWNER,
    });

    await request(server)
      .get("/webhook-endpoints")
      .set("Authorization", `Bearer ${token}`)
      .expect(200);
  });

  it("should reject requests without a JWT when retrieving webhook endpoints", async () => {
    await request(server).get("/webhook-endpoints").expect(401);
  });

  it("should forbid MEMBER from retrieving webhook endpoints", async () => {
    const token = jwtService.sign({
      sub: "user-3",
      accountId: "account-1",
      role: AccountRole.MEMBER,
    });

    await request(server)
      .get("/webhook-endpoints")
      .set("Authorization", `Bearer ${token}`)
      .expect(403);
  });

  //create a webhook endpoint belonging to account-2,
  // then authenticate as OWNER of account-1
  it("should only retrieve webhook endpoints belonging to the authenticated account", async () => {
    await prisma.webhookEndpoint.create({
      data: {
        url: "https://example.com/company-2",
        description: "Company 2 Webhook",
        accountId: "account-2",
      },
    });

    const token = jwtService.sign({
      sub: "user-1",
      accountId: "account-1",
      role: AccountRole.OWNER,
    });

    const response = await request(server)
      .get("/webhook-endpoints")
      .set("Authorization", `Bearer ${token}`)
      .expect(200);

    expect(response.body).not.toContainEqual(
      expect.objectContaining({
        description: "Company 2 Webhook",
      }),
    );
  });

  it("should allow OWNER to retrieve a single webhook endpoint", async () => {
    const endpoint = await prisma.webhookEndpoint.create({
      data: {
        url: "https://example.com/owner-webhook",
        description: "Owner Webhook",
        accountId: "account-1",
      },
    });

    const token = jwtService.sign({
      sub: "user-1",
      accountId: "account-1",
      role: AccountRole.OWNER,
    });

    await request(server)
      .get(`/webhook-endpoints/${endpoint.id}`)
      .set("Authorization", `Bearer ${token}`)
      .expect(200);
  });

  afterEach(async () => {
    await prisma.webhookEndpoint.deleteMany({
      where: {
        accountId: {
          in: ["account-1", "account-2"],
        },
      },
    });

    await prisma.account.deleteMany({
      where: {
        id: {
          in: ["account-1", "account-2"],
        },
      },
    });

    if (app) {
      await app.close();
    }
  });
});
