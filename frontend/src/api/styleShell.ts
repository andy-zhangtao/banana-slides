import { apiClient, getImageUrl } from './client';
import type { ApiResponse } from '@/types';

export interface StyleShellPage {
  id: string;
  set_id: string;
  page_index: number;
  original_url?: string | null;
  cleaned_url?: string | null;
  thumb_url?: string | null;
  detext_status: string;
  detext_error?: string | null;
  detext_attempt: number;
  user_keep: boolean;
  sort_order: number;
}

export interface StyleShellSet {
  id: string;
  owner_user_id?: string | null;
  workspace_project_id?: string | null;
  name: string;
  source_filename?: string | null;
  page_count: number;
  status: string;
  error_message?: string | null;
  aspect_ratio?: string | null;
  created_at?: string;
  updated_at?: string;
  pages?: StyleShellPage[];
}

export const createStyleShellFromPpt = async (
  file: File,
  name?: string
): Promise<
  ApiResponse<{
    set_id: string;
    workspace_project_id?: string;
    task_id: string;
    status: string;
    page_count: number;
  }>
> => {
  const formData = new FormData();
  formData.append('file', file);
  if (name) formData.append('name', name);
  const response = await apiClient.post('/api/style-shells/from-ppt', formData);
  return response.data;
};

export const listStyleShells = async (): Promise<ApiResponse<{ sets: StyleShellSet[] }>> => {
  const response = await apiClient.get('/api/style-shells');
  return response.data;
};

export const getStyleShell = async (
  setId: string
): Promise<ApiResponse<StyleShellSet>> => {
  const response = await apiClient.get(`/api/style-shells/${setId}`);
  return response.data;
};

export const patchStyleShellPage = async (
  setId: string,
  pageId: string,
  userKeep: boolean
): Promise<ApiResponse<{ page: StyleShellPage }>> => {
  const response = await apiClient.patch(`/api/style-shells/${setId}/pages/${pageId}`, {
    user_keep: userKeep,
  });
  return response.data;
};

export const retryStyleShellDetext = async (
  setId: string,
  pageId: string
): Promise<ApiResponse<{ page: StyleShellPage }>> => {
  const response = await apiClient.post(
    `/api/style-shells/${setId}/pages/${pageId}/retry-detext`
  );
  return response.data;
};

export const confirmStyleShell = async (
  setId: string
): Promise<ApiResponse<{ set: StyleShellSet }>> => {
  const response = await apiClient.post(`/api/style-shells/${setId}/confirm`);
  return response.data;
};

export const deleteStyleShell = async (
  setId: string
): Promise<ApiResponse<{ deleted: boolean }>> => {
  const response = await apiClient.delete(`/api/style-shells/${setId}`);
  return response.data;
};

export const styleShellImageUrl = (path?: string | null): string => {
  if (!path) return '';
  return getImageUrl(path);
};
