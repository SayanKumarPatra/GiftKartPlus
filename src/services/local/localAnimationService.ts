import type {
  IMobileAnimationService,
  MobileAnimationListResult,
  MobileAnimationUploadProgress,
} from '../interfaces';
import type { MobileAnimationBanner } from '../../types';
import type { ValidatedAnimationFile } from '../../utils/animationValidation';

const SUPABASE_REQUIRED_ERROR =
  'Supabase backend is required for dynamic animation banner uploads. Configure VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY.';

export class LocalMobileAnimationService implements IMobileAnimationService {
  async getPublishedAnimation(): Promise<MobileAnimationBanner | null> {
    return null;
  }

  async listAllAnimations(): Promise<MobileAnimationListResult> {
    return { items: [], migrationRequired: false };
  }

  async uploadAndPublishAnimation(
    _validated: ValidatedAnimationFile,
    _onProgress?: (progress: MobileAnimationUploadProgress) => void
  ): Promise<MobileAnimationBanner> {
    throw new Error(SUPABASE_REQUIRED_ERROR);
  }

  async publishExistingAnimation(_animationId: string): Promise<MobileAnimationBanner> {
    throw new Error(SUPABASE_REQUIRED_ERROR);
  }

  async rollbackToBackup(_backupId?: string): Promise<MobileAnimationBanner> {
    throw new Error(SUPABASE_REQUIRED_ERROR);
  }

  async disableAnimation(_animationId: string): Promise<MobileAnimationBanner> {
    throw new Error(SUPABASE_REQUIRED_ERROR);
  }

  async removeAnimation(_animationId: string): Promise<void> {
    throw new Error(SUPABASE_REQUIRED_ERROR);
  }
}
