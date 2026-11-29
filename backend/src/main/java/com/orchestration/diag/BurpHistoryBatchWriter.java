package com.orchestration.diag;

import java.util.List;

interface BurpHistoryBatchWriter { void save(List<BurpHistoryItem> batch); }
