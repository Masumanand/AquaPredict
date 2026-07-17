"""
Schema Mapper — Feature Abstraction Layer
Maps arbitrary dataset column names to the standard AquaPredict feature schema.
Supports both core physicochemical features and extended pollution features.
"""
import yaml
import os
import pandas as pd


class SchemaMapper:
    def __init__(self, config_path=None):
        if not config_path:
            config_path = os.path.join(os.path.dirname(__file__), 'model_config.yaml')

        with open(config_path, 'r') as f:
            self.config = yaml.safe_load(f)

        self.standard_features = self.config['features']['standard']
        self.pollution_features = self.config['features']['pollution_extended']
        self.mappings = self.config['features']['mappings']
        self.reasoning_map = self.config.get('reasoning_map', {})

    def map_dataframe(self, df, feature_set='standard'):
        """
        Maps an arbitrary DataFrame's columns to the standard schema.

        Args:
            df: Input DataFrame with raw column names.
            feature_set: 'standard' (core 5) or 'pollution' (extended with heavy metals).

        Returns:
            (mapped_df, found_features): Renamed DataFrame and list of matched feature names.
        """
        target_features = (
            self.pollution_features if feature_set == 'pollution'
            else self.standard_features
        )

        # Build rename dict: raw col → standard name
        rename_dict = {}
        for col in df.columns:
            if col in self.mappings:
                rename_dict[col] = self.mappings[col]
            elif col.lower() in target_features:
                rename_dict[col] = col.lower()

        mapped_df = df.rename(columns=rename_dict)

        # Lowercase any remaining columns for consistency
        mapped_df.columns = [c.lower() if c not in rename_dict.values() else c
                             for c in mapped_df.columns]

        found_features = [f for f in target_features if f in mapped_df.columns]

        missing = set(target_features) - set(found_features)
        if missing:
            print(f"  [SchemaMapper] Warning — features missing from dataset: {missing}")

        return mapped_df, found_features

    def get_reasoning(self, feature_name):
        """Returns a human-readable reasoning string for a given feature."""
        return self.reasoning_map.get(
            feature_name,
            f"{feature_name} is a key water quality indicator."
        )


# Singleton
schema_mapper = SchemaMapper()
