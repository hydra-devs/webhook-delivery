import { Test, TestingModule } from "@nestjs/testing";
import { INestApplication } from "@nestjs/common";
import { AppModule } from "../app.module";
import request from "supertest";
import { JwtService } from "@nestjs/jwt";
import { AccountRole } from "../../generated/prisma/enums";
import { Server } from "http";

describe("Auth (e2e)", () => {
  let app: INestApplication;
  let jwtService: JwtService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    jwtService = module.get<JwtService>(JwtService);

    app = module.createNestApplication();

    await app.init();
  });

  it("should reject requests without a JWT", async () => {
    await request(app.getHttpServer() as Server)
      .get("/events")
      .expect(401);
  });

  it("should reject requests with an invalid JWT", async () => {
    await request(app.getHttpServer() as Server)
      .get("/events")
      .set("Authorization", "Bearer invalid-token")
      .expect(401);
  });

  it("should allow requests with a valid JWT", async () => {
    const token = jwtService.sign({
      sub: "user-1",
      accountId: "account-1",
      role: "OWNER",
    });

    await request(app.getHttpServer() as Server)
      .get("/events")
      //set the header
      .set("Authorization", `Bearer ${token}`)
      .expect(200);
  });

  it("should reject an expired JWT", async () => {
    const token = jwtService.sign(
      {
        sub: "user-1",
        accountId: "account-1",
        role: "OWNER",
      },
      {
        expiresIn: "-1s",
      },
    );

    await request(app.getHttpServer() as Server)
      .get("/events")
      .set("Authorization", `Bearer ${token}`)
      .expect(401);
  });
  it("should allow OWNER to access events", async () => {
    const token = jwtService.sign({
      sub: "user-1",
      accountId: "account-1",
      role: AccountRole.OWNER,
    });

    await request(app.getHttpServer() as Server)
      .get("/events")
      .set("Authorization", `Bearer ${token}`)
      .expect(200);
  });

  it("should allow ADMIN to access events", async () => {
    const token = jwtService.sign({
      sub: "user-2",
      accountId: "account-1",
      role: AccountRole.ADMIN,
    });

    await request(app.getHttpServer() as Server)
      .get("/events")
      .set("Authorization", `Bearer ${token}`)
      .expect(200);
  });

  it("should forbid MEMBER from accessing events", async () => {
    const token = jwtService.sign({
      sub: "user-3",
      accountId: "account-1",
      role: AccountRole.MEMBER,
    });

    await request(app.getHttpServer() as Server)
      .get("/events")
      .set("Authorization", `Bearer ${token}`)
      .expect(403);
  });

  afterEach(async () => {
    await app.close();
  });
});
