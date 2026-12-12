import { Test } from '@nestjs/testing';
import { IS_PUBLIC_KEY } from './modules/auth/infrastructure/adapters/in/http/decorators/public.decorator';
import { AppController } from './app.controller';
import { AppService } from './app.service';

describe('AppController', () => {
  let appController: AppController;

  beforeEach(() => {
    const appService = new AppService();
    appController = new AppController(appService);
  });

  describe('root', () => {
    it('should return "Hello World!"', () => {
      expect(appController.getHello()).toBe('Hello World!');
    });
  });

  describe('health', () => {
    it('returns HTTP 200 payload with status ok and ISO-8601 timestamp without auth', async () => {
      const moduleRef = await Test.createTestingModule({
        controllers: [AppController],
        providers: [AppService],
      }).compile();
      const controller = moduleRef.get(AppController);
      const result = controller.getHealth();

      expect(result.status).toBe('ok');
      expect(typeof result.timestamp).toBe('string');
      expect(new Date(result.timestamp).toISOString()).toBe(result.timestamp);
      expect(Reflect.getMetadata(IS_PUBLIC_KEY, AppController.prototype.getHealth)).toBe(true);
    });
  });
});
