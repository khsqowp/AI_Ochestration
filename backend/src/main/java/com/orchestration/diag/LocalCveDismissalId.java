package com.orchestration.diag;

import jakarta.persistence.Embeddable;
import java.io.Serializable;

@Embeddable
class LocalCveDismissalId implements Serializable {
  private String inputKey;
  private String vendor;
  private String product;

  protected LocalCveDismissalId() {}
  LocalCveDismissalId(String inputKey, String vendor, String product) {
    this.inputKey = inputKey; this.vendor = vendor; this.product = product;
  }
  String getVendor() { return vendor; }
  String getProduct() { return product; }
  @Override public boolean equals(Object other) {
    return other instanceof LocalCveDismissalId id && inputKey.equals(id.inputKey)
        && vendor.equals(id.vendor) && product.equals(id.product);
  }
  @Override public int hashCode() { return java.util.Objects.hash(inputKey, vendor, product); }
}
