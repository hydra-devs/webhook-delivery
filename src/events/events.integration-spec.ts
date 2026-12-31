import { Test, TestingModule } from "@nestjs/testing";
import { EventsService } from "./events.service";
import { PrismaService } from "../prisma/prisma.service";

describe("EventsService Integration", () => {
  let module: TestingModule;
  let eventsService: EventsService;
  let prisma: PrismaService;

  beforeAll(async () => {
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;

    module = await Test.createTestingModule({
      providers: [EventsService, PrismaService],
    }).compile();

    eventsService = module.get<EventsService>(EventsService);
    prisma = module.get<PrismaService>(PrismaService);

    await prisma.$connect();
  });

  afterAll(async () => {
    await prisma.$disconnect();
    await module.close();
  });
});
