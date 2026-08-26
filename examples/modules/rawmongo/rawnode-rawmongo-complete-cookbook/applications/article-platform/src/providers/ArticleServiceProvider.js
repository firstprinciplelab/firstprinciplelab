import { ArticleRepository } from '../repositories/ArticleRepository.js';
import { StoreArticleRequest } from '../requests/StoreArticleRequest.js';
import { ArticleService } from '../services/ArticleService.js';
import { ArticleController } from '../controllers/ArticleController.js';

export class ArticleServiceProvider {
  constructor(app) { this.app = app; }
  register() {
    this.app.singleton?.('article.repository', () => new ArticleRepository());
    this.app.singleton?.('article.request.store', () => new StoreArticleRequest());
    this.app.singleton?.('article.service', () => new ArticleService(
      this.app.resolve('article.repository'),
      this.app.resolve?.('events'),
    ));
    this.app.singleton?.('article.controller', () => new ArticleController({
      repository: this.app.resolve('article.repository'),
      service: this.app.resolve('article.service'),
      request: this.app.resolve('article.request.store'),
    }));
  }
}

export default ArticleServiceProvider;
