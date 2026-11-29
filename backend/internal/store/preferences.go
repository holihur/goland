package store

import (
	"context"
	"time"

	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/bson/primitive"
	"go.mongodb.org/mongo-driver/mongo"
	"go.mongodb.org/mongo-driver/mongo/options"
)

type UserPreferences struct {
	UserID    primitive.ObjectID `bson:"_id"`
	Data      map[string]any     `bson:"data"`
	UpdatedAt time.Time          `bson:"updatedAt"`
}

func (s *Store) GetUserPreferences(ctx context.Context, userID primitive.ObjectID) (*UserPreferences, error) {
	var prefs UserPreferences
	err := s.Preferences.FindOne(ctx, bson.M{"_id": userID}).Decode(&prefs)
	if err != nil {
		if err == mongo.ErrNoDocuments {
			return &UserPreferences{UserID: userID, Data: map[string]any{}}, nil
		}
		return nil, err
	}
	if prefs.Data == nil {
		prefs.Data = map[string]any{}
	}
	return &prefs, nil
}

func (s *Store) SaveUserPreferences(ctx context.Context, userID primitive.ObjectID, values map[string]any) error {
	now := time.Now().UTC()
	set := bson.M{"updatedAt": now}
	for key, value := range values {
		set["data."+key] = value
	}
	_, err := s.Preferences.UpdateOne(ctx, bson.M{"_id": userID},
		bson.M{"$set": set}, options.Update().SetUpsert(true))
	return err
}
