export type ChatMessage = {
  role: "user" | "assistant";
  content: string;
};

export type ApprovalStage = "awaiting_initial" | "awaiting_extra" | "approved";

export type PendingOrderApproval = {
  confirmationId: string;
  restaurantId: string;
  restaurantName: string;
  items: Array<{
    dishId: string;
    dishName: string;
    unitPrice: number;
    quantity: number;
    lineTotal: number;
  }>;
  total: number;
  userBudget: number;
  budgetExceeded: boolean;
  requiresExtraConfirmation: boolean;
  explicitMaxTotal: number | null;
  expiresAt: string;
  createdInTurn: number;
  stage: ApprovalStage;
  initialApprovedTurn: number | null;
};

export type ChatSession = {
  userId: string;
  messages: ChatMessage[];
  turnCounter: number;
  activeMaxTotal: number | null;
  pendingApproval: PendingOrderApproval | null;
  updatedAt: number;
};

const MAX_MESSAGES = 24;
const SESSION_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours

const sessions = new Map<string, ChatSession>();

const cleanupTimer = setInterval(() => {
  const cutoff = Date.now() - SESSION_TTL_MS;
  for (const [userId, session] of sessions) {
    if (session.updatedAt < cutoff) {
      sessions.delete(userId);
    }
  }
}, 15 * 60 * 1000);
cleanupTimer.unref();

export function getOrCreateChatSession(userId: string): ChatSession {
  let session = sessions.get(userId);
  if (!session) {
    session = {
      userId,
      messages: [],
      turnCounter: 0,
      activeMaxTotal: null,
      pendingApproval: null,
      updatedAt: Date.now(),
    };
    sessions.set(userId, session);
  }
  session.updatedAt = Date.now();
  return session;
}

export function appendChatMessage(
  session: ChatSession,
  message: ChatMessage
): void {
  session.messages.push(message);
  if (session.messages.length > MAX_MESSAGES) {
    session.messages.splice(0, session.messages.length - MAX_MESSAGES);
  }
  session.updatedAt = Date.now();
}

export function clearPendingApproval(session: ChatSession): void {
  session.pendingApproval = null;
  session.updatedAt = Date.now();
}

export function resetChatSession(userId: string): void {
  sessions.delete(userId);
}

export function getChatSessionSnapshot(userId: string) {
  const session = sessions.get(userId);
  if (!session) {
    return {
      messageCount: 0,
      turnCounter: 0,
      activeMaxTotal: null,
      pendingApproval: null,
    };
  }

  // Drop expired pending approval automatically on read
  if (
    session.pendingApproval &&
    Date.parse(session.pendingApproval.expiresAt) <= Date.now()
  ) {
    session.pendingApproval = null;
  }

  return {
    messageCount: session.messages.length,
    turnCounter: session.turnCounter,
    activeMaxTotal: session.activeMaxTotal,
    pendingApproval: session.pendingApproval
      ? {
          confirmationId: session.pendingApproval.confirmationId,
          restaurantId: session.pendingApproval.restaurantId,
          restaurantName: session.pendingApproval.restaurantName,
          total: session.pendingApproval.total,
          userBudget: session.pendingApproval.userBudget,
          budgetExceeded: session.pendingApproval.budgetExceeded,
          requiresExtraConfirmation:
            session.pendingApproval.requiresExtraConfirmation,
          explicitMaxTotal: session.pendingApproval.explicitMaxTotal,
          expiresAt: session.pendingApproval.expiresAt,
          stage: session.pendingApproval.stage,
        }
      : null,
  };
}
