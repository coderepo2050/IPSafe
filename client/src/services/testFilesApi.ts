import { API_CONFIG, buildApiUrl } from "@/config/api";

export interface TestDataFile {
  id: string;
  file_name: string;
  mime_type: string;
  created_at: string;
  thumbnail_path?: string;
  thumbnail_id?: string;
}

export interface UploadFileResponse {
  file_id: string;
  file_name: string;
}

export interface UploadDatasetFileParams {
  file: File;
  datasetId: string;
}

export interface ListFilesResponse {
  status: string;
  files: TestDataFile[];
}

export interface DeleteFileResponse {
  status: string;
  message: string;
}

// File format validation
const ALLOWED_FILE_TYPES = [
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'text/plain',
  'text/html',
  'application/json',
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/gif',
  'image/webp',
  'image/bmp',
  'image/svg+xml'
];

const MAX_FILE_SIZE = 50 * 1024 * 1024; // 50MB

const validateFile = (file: File): void => {
  // Check file type
  if (!ALLOWED_FILE_TYPES.includes(file.type)) {
    throw new Error(`File type ${file.type} is not supported. Allowed types: PDF, Word, Text, HTML, JSON, Images`);
  }

  // Check file size
  if (file.size > MAX_FILE_SIZE) {
    throw new Error(`File size ${(file.size / 1024 / 1024).toFixed(2)}MB exceeds maximum allowed size of 50MB`);
  }

  // Check file name
  if (!file.name || file.name.trim() === '') {
    throw new Error('File name is required');
  }
};

export interface Dataset {
  id: string;
  name: string;
  description: string;
  created_at: string;
}

export interface DatasetFile {
  id?: string;
  file_id?: string;
  file_name: string;
  thumbnail: string;
  mime_type?: string;
  created_at?: string;
}

export interface ListDatasetsResponse {
  status: string;
  datasets?: Dataset[];
}

export interface CreateDatasetResponse {
  id?: string;
  status?: string;
  message?: string;
}

export interface DeleteDatasetResponse {
  status: string;
  message?: string;
}

export interface DeleteDatasetFileResponse {
  status: string;
  message?: string;
}

export interface ListDatasetFilesResponse {
  status: string;
  test_files?: DatasetFile[];
  files?: DatasetFile[];
  parsed_files?: DatasetFile[];
  textprocessing_files?: DatasetFile[];
  text_processed_files?: DatasetFile[];
  chunking_files?: DatasetFile[];
  chunked_files?: DatasetFile[];
}

export const testFilesApi = {
  // Query: List Datasets (CQRS Read Operation)
  async listDatasets(): Promise<ListDatasetsResponse> {
    console.log('📋 Test Files API: Listing datasets...');
    
    const response = await fetch(buildApiUrl(API_CONFIG.ENDPOINTS.EVALUATION.LIST_DATASETS), {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
      },
      credentials: 'include',
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error('❌ List datasets failed:', response.status, errorText);
      throw new Error(`Failed to list datasets: ${response.status} ${response.statusText}`);
    }

    const result = await response.json();
    console.log('✅ Datasets listed successfully:', result);
    
    // Handle both array response and object response
    if (Array.isArray(result)) {
      return { status: 'success', datasets: result };
    }
    return result;
  },

  // Command: Create Dataset (CQRS Write Operation)
  async createDataset(params: { name: string; description?: string }): Promise<CreateDatasetResponse> {
    console.log('📁 Test Files API: Creating dataset...', params);

    const response = await fetch(buildApiUrl(API_CONFIG.ENDPOINTS.EVALUATION.CREATE_DATASET), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      credentials: 'include',
      body: JSON.stringify({
        name: params.name,
        description: params.description || '',
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error('❌ Create dataset failed:', response.status, errorText);
      if (response.status === 409) {
        const name = params.name;
        throw new Error(`A dataset named "${name}" already exists. Please choose a different name.`);
      }
      let errorMessage = 'Failed to create dataset. Please try again.';
      try {
        const errorJson = JSON.parse(errorText);
        errorMessage = errorJson.message || errorJson.detail || errorMessage;
      } catch {
        if (errorText) errorMessage = errorText;
      }
      throw new Error(errorMessage);
    }

    const result = await response.json();
    console.log('✅ Dataset created successfully:', result);
    return result;
  },

  // Query: List Dataset Files (CQRS Read Operation)
  async listDatasetFiles(params: {
    step: string;
    parser_profile?: string;
    textprocessing_profile?: string;
    // Legacy alias kept for backward compatibility; prefer textprocessing_profile
    text_processing_profile?: string;
    chunking_profile?: string;
    dataset_name: string;
    // NOTE: `include_output` is deliberately absent. This endpoint ignores it —
    // verified against the live backend, identical response with and without —
    // and the forwarding was removed. Declaring it here made callers believe
    // they were requesting output that was silently dropped.
  }): Promise<ListDatasetFilesResponse> {
    console.log('📋 Test Files API: Listing dataset files...', params);
    
    // Use the profile files endpoint if we have profile information
    const useProfileEndpoint = params.parser_profile || params.textprocessing_profile || params.text_processing_profile || params.chunking_profile;

    // Normalize text processing profile param to match backend contract (textprocessing_profile)
    const textprocessingProfile = params.textprocessing_profile ?? params.text_processing_profile;
    
    if (useProfileEndpoint) {
      // Use GET /evaluation/profile/files/list with query parameters
      const queryParams = new URLSearchParams();
      queryParams.append('dataset_name', params.dataset_name);
      queryParams.append('step', params.step);
      
      if (params.parser_profile) {
        queryParams.append('parser_profile', params.parser_profile);
      }
      if (textprocessingProfile) {
        queryParams.append('textprocessing_profile', textprocessingProfile);
      }
      if (params.chunking_profile) {
        queryParams.append('chunking_profile', params.chunking_profile);
      }

      const url = `${buildApiUrl(API_CONFIG.ENDPOINTS.EVALUATION.PROFILE_FILES_LIST)}?${queryParams.toString()}`;
      console.log('🔗 Using profile files endpoint:', url);
      
      const response = await fetch(url, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: 'include',
      });

      if (!response.ok) {
        const errorText = await response.text();
        console.error('❌ List profile files failed:', response.status, errorText);
        throw new Error(`Failed to list profile files: ${response.status} ${response.statusText}`);
      }

      const result = await response.json();
      console.log('✅ Profile files listed successfully:', result);
      return result;
    } else {
      // Fallback to basic dataset files endpoint
      const requestBody = {
        dataset_name: params.dataset_name
      };

      const response = await fetch(buildApiUrl(API_CONFIG.ENDPOINTS.EVALUATION.LIST_FILES), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: 'include',
        body: JSON.stringify(requestBody),
      });

      if (!response.ok) {
        const errorText = await response.text();
        console.error('❌ List dataset files failed:', response.status, errorText);
        throw new Error(`Failed to list dataset files: ${response.status} ${response.statusText}`);
      }

      const result = await response.json();
      console.log('✅ Dataset files listed successfully:', result);
      return result;
    }
  },

  // Command: Upload File (CQRS Write Operation)
  async uploadFile(file: File): Promise<UploadFileResponse> {
    console.log('📤 Test Files API: Uploading file...', { name: file.name, type: file.type, size: file.size });
    
    // Validate file before upload
    validateFile(file);

    const formData = new FormData();
    formData.append('file', file);

    const response = await fetch(buildApiUrl(API_CONFIG.ENDPOINTS.TEST_FILES.UPLOAD), {
      method: 'POST',
      body: formData,
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error('❌ Upload failed:', response.status, errorText);
      throw new Error(`Failed to upload file: ${response.status} ${response.statusText}`);
    }

    const result = await response.json();
    console.log('✅ File uploaded successfully:', result);
    return result;
  },

  // Command: Delete Dataset (CQRS Write Operation)
  async deleteDataset(datasetId: string): Promise<DeleteDatasetResponse> {
    console.log('🗑️ Test Files API: Deleting dataset...', { datasetId });

    const response = await fetch(buildApiUrl(`${API_CONFIG.ENDPOINTS.EVALUATION.DELETE_DATASET}/${datasetId}`), {
      method: 'DELETE',
      headers: {
        'Content-Type': 'application/json',
      },
      credentials: 'include',
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error('❌ Delete dataset failed:', response.status, errorText);
      throw new Error(`Failed to delete dataset: ${response.status} ${response.statusText}`);
    }

    const result = await response.json();
    console.log('✅ Dataset deleted successfully:', result);
    return result;
  },

  // Command: Delete Dataset File (CQRS Write Operation)
  async deleteDatasetFile(fileId: string): Promise<DeleteDatasetFileResponse> {
    console.log('🗑️ Test Files API: Deleting dataset file...', { fileId });

    const response = await fetch(buildApiUrl(`${API_CONFIG.ENDPOINTS.EVALUATION.DELETE_FILE}/${fileId}`), {
      method: 'DELETE',
      headers: {
        'Content-Type': 'application/json',
      },
      credentials: 'include',
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error('❌ Delete dataset file failed:', response.status, errorText);
      throw new Error(`Failed to delete dataset file: ${response.status} ${response.statusText}`);
    }

    const result = await response.json();
    console.log('✅ Dataset file deleted successfully:', result);
    return result;
  },

  // Command: Upload File to Dataset (CQRS Write Operation)
  async uploadDatasetFile(params: UploadDatasetFileParams): Promise<UploadFileResponse> {
    const { file, datasetId } = params;
    console.log('📤 Test Files API: Uploading file to dataset...', { name: file.name, type: file.type, size: file.size, datasetId });

    if (!datasetId || datasetId.trim() === '') {
      throw new Error('Dataset ID is required for upload');
    }

    // Validate file before upload
    validateFile(file);

    const formData = new FormData();
    formData.append('file', file);
    formData.append('dataset_id', datasetId);

    const response = await fetch(buildApiUrl(API_CONFIG.ENDPOINTS.EVALUATION.UPLOAD), {
      method: 'POST',
      body: formData,
      credentials: 'include',
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error('❌ Upload failed:', response.status, errorText);
      throw new Error(`Failed to upload file: ${response.status} ${response.statusText}`);
    }

    const result = await response.json();
    console.log('✅ File uploaded successfully:', result);
    return result;
  },

  // Query: List Files (CQRS Read Operation)
  async listFiles(): Promise<ListFilesResponse> {
    console.log('📋 Test Files API: Listing files...');
    
    const response = await fetch(buildApiUrl(API_CONFIG.ENDPOINTS.TEST_FILES.LIST), {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
      },
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error('❌ List files failed:', response.status, errorText);
      throw new Error(`Failed to list files: ${response.status} ${response.statusText}`);
    }

    const result = await response.json();
    console.log('✅ Files listed successfully:', result);
    return result;
  },

  // Command: Delete File (CQRS Write Operation)
  // Query: Read File Content (CQRS Read Operation)
  async readFile(fileId: string, options?: { include_output?: boolean }): Promise<any> {
    console.log('📖 Test Files API: Reading file...', { fileId, options });
    
    if (!fileId || fileId.trim() === '') {
      throw new Error('File ID is required for reading');
    }

    // Build URL with query parameters
    let url = `${API_CONFIG.ENDPOINTS.EVALUATION.READ_FILE}/${fileId}`;
    if (options?.include_output) {
      url += '?include_output=true';
    }

    const response = await fetch(buildApiUrl(url), {
      method: 'GET',
      headers: {
        accept: 'application/json',
      },
      credentials: 'include',
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error('❌ Read file failed:', response.status, errorText);
      throw new Error(`Failed to read file: ${response.status} ${response.statusText}`);
    }

    const contentType = response.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      const result = await response.json();
      console.log('✅ File read successfully:', result);
      return result;
    }

    const arrayBuffer = await response.arrayBuffer();
    const bytes = new Uint8Array(arrayBuffer);

    let binary = '';
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      const end = Math.min(i + chunkSize, bytes.length);
      for (let j = i; j < end; j++) {
        binary += String.fromCharCode(bytes[j]);
      }
    }

    const base64 = btoa(binary);
    const result = {
      status: 'success',
      file_content: base64,
      content_type: contentType,
      size: bytes.length,
    };
    console.log('✅ File read successfully:', { status: result.status, content_type: result.content_type, size: result.size });
    return result;
  },

  // Command: Delete File (CQRS Write Operation)
  async deleteFile(fileId: string): Promise<DeleteFileResponse> {
    console.log('🗑️ Test Files API: Deleting file...', { fileId });
    
    if (!fileId || fileId.trim() === '') {
      throw new Error('File ID is required for deletion');
    }

    const response = await fetch(buildApiUrl(`${API_CONFIG.ENDPOINTS.TEST_FILES.DELETE}/${fileId}`), {
      method: 'DELETE',
      headers: {
        'Content-Type': 'application/json',
      },
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error('❌ Delete failed:', response.status, errorText);
      throw new Error(`Failed to delete file: ${response.status} ${response.statusText}`);
    }

    const result = await response.json();
    console.log('✅ File deleted successfully:', result);
    return result;
  },

  // Command: Save Text Processing Output (CQRS Write Operation)
  async saveTextProcessingOutput(params: {
    test_file_id: string | number;
    parser_profile_name: string | number;
    textprocessing_profile_name: string | number;
    output_json: any;
  }): Promise<any> {
    console.log('� TEST FILES API: Starting saveTextProcessingOutput');
    console.log('📥 Input parameters:', {
      test_file_id: params.test_file_id,
      parser_profile_name: params.parser_profile_name,
      textprocessing_profile_name: params.textprocessing_profile_name,
      output_json_type: typeof params.output_json,
      output_json_keys: params.output_json && typeof params.output_json === 'object' ? Object.keys(params.output_json) : 'N/A'
    });

    const testFileId = params.test_file_id?.toString().trim();
    const parserProfile = params.parser_profile_name?.toString().trim();
    const textProcessingProfile = params.textprocessing_profile_name?.toString().trim();

    console.log('🔍 Validated parameters:', {
      testFileId,
      parserProfile,
      textProcessingProfile
    });

    if (!testFileId) {
      throw new Error('Test file ID is required');
    }
    if (!parserProfile) {
      throw new Error('Parser profile name is required');
    }
    if (!textProcessingProfile) {
      throw new Error('Text processing profile name is required');
    }
    if (!params.output_json) {
      throw new Error('Output JSON is required');
    }

    const payload = {
      test_file_id: testFileId,
      parser_profile_name: parserProfile,
      textprocessing_profile_name: textProcessingProfile,
      output_json: params.output_json,
    };

    console.log('📦 Request payload:', JSON.stringify(payload, null, 2));

    // Use proxy endpoint to avoid CORS
    const apiUrl = buildApiUrl(API_CONFIG.ENDPOINTS.EVALUATION.PROFILE_TEXTPROCESSING_FILE_OUTPUT_SAVE);
    console.log('🌐 Making request to:', apiUrl);

    const response = await fetch(apiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'accept': 'application/json',
      },
      credentials: 'include',
      body: JSON.stringify(payload),
    });

    console.log('📡 Response status:', response.status);
    console.log('📡 Response headers:', Object.fromEntries(response.headers.entries()));

    if (!response.ok) {
      const errorText = await response.text();
      console.error('❌ Save text processing output failed:', {
        status: response.status,
        statusText: response.statusText,
        errorText
      });
      throw new Error(`Failed to save text processing output: ${response.status} ${response.statusText} - ${errorText}`);
    }

    const result = await response.json();
    console.log('✅ Text processing output saved successfully:', result);
    return result;
  },

  // Command: Save Chunking Output (CQRS Write Operation)
  async saveChunkingOutput(params: {
    test_file_id: string | number;
    parser_profile_name: string | number;
    textprocessing_profile_name?: string | number;
    chunking_profile_name: string | number;
    chunk_count: number;
    output_json: any;
  }): Promise<any> {
    console.log('💾 TEST FILES API: Starting saveChunkingOutput');
    console.log('📥 Input parameters:', {
      test_file_id: params.test_file_id,
      parser_profile_name: params.parser_profile_name,
      textprocessing_profile_name: params.textprocessing_profile_name,
      chunking_profile_name: params.chunking_profile_name,
      chunk_count: params.chunk_count,
      output_json_type: typeof params.output_json,
      output_json_keys: params.output_json && typeof params.output_json === 'object' ? Object.keys(params.output_json) : 'N/A'
    });

    const testFileId = params.test_file_id?.toString().trim();
    const parserProfile = params.parser_profile_name?.toString().trim();
    const textProcessingProfile = params.textprocessing_profile_name?.toString().trim();
    const chunkingProfile = params.chunking_profile_name?.toString().trim();

    console.log('🔍 Validated parameters:', {
      testFileId,
      parserProfile,
      textProcessingProfile,
      chunkingProfile,
      chunk_count: params.chunk_count
    });

    if (!testFileId) {
      throw new Error('Test file ID is required');
    }
    if (!parserProfile) {
      throw new Error('Parser profile name is required');
    }
    if (!chunkingProfile) {
      throw new Error('Chunking profile name is required');
    }
    if (!params.output_json) {
      throw new Error('Output JSON is required');
    }

    const payload = {
      test_file_id: testFileId,
      parser_profile_name: parserProfile,
      chunking_profile_name: chunkingProfile,
      chunk_count: params.chunk_count,
      output_json: params.output_json,
    };
    if (textProcessingProfile) {
      Object.assign(payload, { textprocessing_profile_name: textProcessingProfile });
    }

    console.log('📦 Request payload:', JSON.stringify(payload, null, 2));

    // Use proxy endpoint to avoid CORS
    const apiUrl = buildApiUrl(API_CONFIG.ENDPOINTS.EVALUATION.SAVE_CHUNKING_OUTPUT);
    console.log('🌐 Making request to:', apiUrl);

    const response = await fetch(apiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'accept': 'application/json',
      },
      credentials: 'include',
      body: JSON.stringify(payload),
    });

    console.log('📡 Response status:', response.status);
    console.log('📡 Response headers:', Object.fromEntries(response.headers.entries()));

    if (!response.ok) {
      const errorText = await response.text();
      console.error('❌ Save chunking output failed:', {
        status: response.status,
        statusText: response.statusText,
        errorText
      });
      throw new Error(`Failed to save chunking output: ${response.status} ${response.statusText} - ${errorText}`);
    }

    const result = await response.json();
    console.log('✅ Chunking output saved successfully:', result);
    return result;
  },

  // Query: Validate UNC Path (RBAC Authorization)
  async validateUNCPath(path: string): Promise<{ path: string; accessible: boolean; read: boolean; write: boolean }> {
    console.log('🔐 Test Files API: Validating UNC path...', { path });

    if (!path || path.trim() === '') {
      throw new Error('Path is required for validation');
    }

    const response = await fetch(buildApiUrl(API_CONFIG.ENDPOINTS.RBAC.VALIDATE_PATH), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'accept': 'application/json',
      },
      credentials: 'include',
      body: JSON.stringify({ path: path.trim() }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error('❌ UNC path validation failed:', response.status, errorText);
      throw new Error(`Failed to validate path: ${response.status} ${response.statusText}`);
    }

    const result = await response.json();
    console.log('✅ UNC path validation result:', result);
    return result;
  },
};
