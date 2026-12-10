export type Role = string;

export type Department = string;

export type User = {
  id: string;
  name: string;
  role: Role;
  tipo_usuario?: string;
  avatar?: string;
  email?: string;
  department?: Department | string;
  active?: boolean;
  /** Controla os acessos de todas as ferramentas. */
  admin_master?: boolean;
};

export type Ferramenta = "marketing" | "comercial" | "relacionamento";

export type Acesso = {
  ferramenta: Ferramenta;
  nivel: string;
};

export type Category = string;

export type Priority = string;

export type Status = string;

export type Comment = {
  id: string;
  userId: string;
  text: string;
  createdAt: string;
};

export type TimelineEvent = {
  id: string;
  type: 'created' | 'assigned' | 'status_changed' | 'commented' | 'transferred' | 'completed' | 'other';
  userId: string;
  description: string;
  createdAt: string;
};

export type TaskCollaborator = {
  id: string;
  taskId: string;
  userId: string;
  category?: string;
  done: boolean;
  doneAt?: string;
};

export type Task = {
  id: string;
  title: string;
  description: string;
  category: Category;
  priority: Priority;
  status: Status;
  requesterId: string;
  requesterName: string;
  department: Department | string;
  assigneeId?: string;
  createdAt: string;
  dueDate: string;
  comments: Comment[];
  timeline: TimelineEvent[];
  collaborators: TaskCollaborator[];
  referenceLinks?: string[];
  notes?: string;
  updatedAt?: string;
  startedAt?: string;
  distributedAt?: string;
  completedAt?: string;
  externalConsultant?: string;
  internalConsultant?: string;
};

export type Notification = {
  id: string;
  userId: string;
  taskId?: string;
  title: string;
  message?: string;
  link?: string;
  type: 'assigned' | 'stage_owner' | 'commented' | 'due_date_changed' | 'mentioned' | 'other';
  read: boolean;
  createdAt: string;
};

export type StageOwner = {
  id: string;
  status: Status;
  userId: string;
};
